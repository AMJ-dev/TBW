<?php

require_once __DIR__ . "/common.php";
finance_require_system_user();

$method = strtoupper((string)($_SERVER["REQUEST_METHOD"] ?? "GET"));
if ($method === "GET") {
    try {
        finance_expire_stale_flutterwave_payments($conn);
        $stmt = $conn->query("SELECT p.id, p.payment_reference, p.receipt_number, p.organisation_id, o.organisation_name AS customer, p.invoice_id, i.invoice_number, p.credit_application_id, ct.name AS credit_tier_name, p.amount, p.currency, p.method, p.bank_reference, (p.proof_of_payment IS NOT NULL AND p.proof_of_payment <> '') AS proof_available, p.status, p.received_at, p.created_at FROM finance_payments p INNER JOIN organisations o ON o.id = p.organisation_id LEFT JOIN finance_invoices i ON i.id = p.invoice_id LEFT JOIN credit_applications ca ON ca.id = p.credit_application_id LEFT JOIN finance_credit_tiers ct ON ct.id = ca.credit_tier_id ORDER BY p.received_at DESC, p.created_at DESC LIMIT 1000");
        $payments = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($payments as &$payment) {
            $payment["amount"] = (float) $payment["amount"];
            $payment["proof_available"] = (bool) $payment["proof_available"];
        }
        unset($payment);
        $orgStmt = $conn->query("SELECT id, organisation_name AS name FROM organisations WHERE verification_status = 'verified' AND organisation_type IN ('importer','agent') ORDER BY organisation_name");
        $invoiceStmt = $conn->query("SELECT i.id, i.invoice_number, i.organisation_id, o.organisation_name AS customer, i.currency, i.amount - COALESCE(p.paid_amount, 0) AS balance FROM finance_invoices i INNER JOIN organisations o ON o.id = i.organisation_id LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid_amount FROM finance_payments WHERE status = 'RECONCILED' AND invoice_id IS NOT NULL GROUP BY invoice_id) p ON p.invoice_id = i.id WHERE i.status = 'ISSUED' AND i.amount > COALESCE(p.paid_amount, 0) ORDER BY i.due_at, i.invoice_number");
        $invoices = $invoiceStmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($invoices as &$invoice) $invoice["balance"] = (float)$invoice["balance"];
        unset($invoice);
        finance_reply(false, "Payments ledger loaded.", ["payments" => $payments, "organisations" => $orgStmt->fetchAll(PDO::FETCH_ASSOC), "invoices" => $invoices]);
    } catch (Throwable $e) {
        error_log("Finance payment ledger load failed: " . $e->getMessage());
        finance_reply(true, "Could not load the payments ledger.", null, 500);
    }
}

if ($method !== "POST") {
    header("Allow: GET, POST");
    finance_reply(true, "Method not allowed.", null, 405);
}

$organisationId = trim((string)($_POST["organisation_id"] ?? ""));
$invoiceId = trim((string)($_POST["invoice_id"] ?? ""));
$amountRaw = trim((string)($_POST["amount"] ?? ""));
$methodCode = strtoupper(trim((string)($_POST["method"] ?? "")));
$bankReference = trim((string)($_POST["bank_reference"] ?? ""));
$receivedAtRaw = trim((string)($_POST["received_at"] ?? ""));
$allowedMethods = ["BANK_TRANSFER"];
$receivedAt = DateTime::createFromFormat("!Y-m-d\TH:i", $receivedAtRaw);

if ($organisationId === "" || !is_numeric($amountRaw) || !is_finite((float)$amountRaw) || (float)$amountRaw <= 0 || (float)$amountRaw > 99999999999999.99 || !in_array($methodCode, $allowedMethods, true) || !$receivedAt || $receivedAt->format("Y-m-d\TH:i") !== $receivedAtRaw || $bankReference === "" || strlen($bankReference) > 150) {
    finance_reply(true, "Enter a customer, invoice, bank transfer reference, received date, and proof of payment.", null, 422);
}

$proofPath = null;
$invoiceCurrency = "NGN";
try {
    if (!isset($_FILES["proof_of_payment"]) || !is_array($_FILES["proof_of_payment"])) finance_reply(true, "Upload proof of payment for this bank transfer.", null, 422);
    $org = $conn->prepare("SELECT 1 FROM organisations WHERE id = :id AND verification_status = 'verified' AND organisation_type IN ('importer','agent') LIMIT 1");
    $org->execute([":id" => $organisationId]);
    if (!$org->fetchColumn()) finance_reply(true, "Select a verified customer organisation.", null, 422);

    $invoiceId = $invoiceId === "" ? null : $invoiceId;
    finance_expire_stale_flutterwave_payments($conn);
    $conn->beginTransaction();
    if ($invoiceId !== null) {
        $invoice = $conn->prepare("SELECT amount, currency FROM finance_invoices WHERE id = :id AND organisation_id = :organisation_id AND status = 'ISSUED' LIMIT 1 FOR UPDATE");
        $invoice->execute([":id" => $invoiceId, ":organisation_id" => $organisationId]);
        $invoiceRow = $invoice->fetch(PDO::FETCH_ASSOC);
        if (!$invoiceRow) finance_abort("Choose an open invoice belonging to this customer.");
        $invoiceAmount = $invoiceRow["amount"];
        $invoiceCurrency = strtoupper((string) $invoiceRow["currency"]);
        $reserved = $conn->prepare("SELECT COALESCE(SUM(amount),0) FROM finance_payments WHERE invoice_id = :id AND status IN ('PENDING','RECONCILED')");
        $reserved->execute([":id" => $invoiceId]);
        if ((float)$amountRaw > (float)$invoiceAmount - (float)$reserved->fetchColumn() + 0.00001) {
            finance_abort("The payment exceeds the remaining invoice balance, including pending receipts.");
        }
    }

    if ($bankReference !== "") {
        $existing = $conn->prepare("SELECT 1 FROM finance_payments WHERE bank_reference = :reference LIMIT 1");
        $existing->execute([":reference" => $bankReference]);
        if ($existing->fetchColumn()) finance_abort("That bank or payment reference has already been recorded.", 409);
    }

    $proofPath = finance_store_payment_proof($_FILES["proof_of_payment"]);
    $id = finance_uuid();
    $paymentReference = "TRN-PAY-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(3)));
    $receiptNumber = "TRN-RCP-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(3)));
    $amount = number_format((float)$amountRaw, 2, ".", "");
    $status = $invoiceId === null ? "UNALLOCATED" : "PENDING";
    $insert = $conn->prepare("INSERT INTO finance_payments (id, payment_reference, receipt_number, organisation_id, invoice_id, amount, currency, method, bank_reference, proof_of_payment, status, received_at, created_by) VALUES (:id, :payment_reference, :receipt_number, :organisation_id, :invoice_id, :amount, :currency, :method, :bank_reference, :proof_of_payment, :status, :received_at, :created_by)");
    $insert->execute([
        ":id" => $id,
        ":payment_reference" => $paymentReference,
        ":receipt_number" => $receiptNumber,
        ":organisation_id" => $organisationId,
        ":invoice_id" => $invoiceId,
        ":amount" => $amount,
        ":currency" => $invoiceCurrency,
        ":method" => $methodCode,
        ":bank_reference" => $bankReference === "" ? null : $bankReference,
        ":proof_of_payment" => $proofPath,
        ":status" => $status,
        ":received_at" => $receivedAt->format("Y-m-d H:i:s"),
        ":created_by" => (string)$my_details->id
    ]);
    finance_audit($conn, (string)$my_details->id, "PAYMENT_RECORDED", "FINANCE_PAYMENT", $id, $paymentReference, [], ["organisation_id" => $organisationId, "invoice_id" => $invoiceId, "amount" => $amount, "currency" => $invoiceCurrency, "status" => $status]);
    $conn->commit();
    finance_reply(false, "Payment recorded and queued for reconciliation.", ["id" => $id, "payment_reference" => $paymentReference, "receipt_number" => $receiptNumber, "status" => $status], 201);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    if ($proofPath !== null) {
        $proofFile = dirname(__DIR__, 2) . "/uploads/" . $proofPath;
        if (is_file($proofFile)) @unlink($proofFile);
    }
    error_log("Finance payment create failed: " . $e->getMessage());
    if ($e instanceof InvalidArgumentException) finance_reply(true, $e->getMessage(), null, 422);
    finance_reply(true, "Could not record this payment. Check the details and try again.", null, 500);
}
