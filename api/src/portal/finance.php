<?php

require_once dirname(__DIR__) . "/finance/common.php";

header("Content-Type: application/json; charset=utf-8");

$organisationId = (string) ($my_details->organisation_id ?? "");
$actorId = (string) ($my_details->id ?? "");
if (($my_details->account_type ?? "") !== "organisation" || $organisationId === "" || $actorId === "") {
    finance_reply(true, "An active organisation account is required.", null, 403);
}

$organisationQuery = $conn->prepare("SELECT verification_status FROM organisations WHERE id = :id LIMIT 1");
$organisationQuery->execute([":id" => $organisationId]);
if ($organisationQuery->fetchColumn() !== "verified") {
    finance_reply(true, "The organisation must be verified before accessing its finance ledger.", null, 403);
}

$method = strtoupper((string) ($_SERVER["REQUEST_METHOD"] ?? "GET"));
if ($method === "GET") {
    try {
        finance_expire_stale_flutterwave_payments($conn);
        $invoiceQuery = $conn->prepare("
            SELECT i.id, i.invoice_number, i.category, i.description, i.amount, i.currency,
                   i.issued_at, i.due_at, i.status,
                   (SELECT ii.shipment_reference FROM finance_invoice_items ii WHERE ii.invoice_id = i.id ORDER BY ii.created_at LIMIT 1) AS shipment_reference,
                   (SELECT ii.bill_of_lading FROM finance_invoice_items ii WHERE ii.invoice_id = i.id ORDER BY ii.created_at LIMIT 1) AS bill_of_lading,
                   COALESCE(p.paid_amount, 0) AS paid_amount,
                   GREATEST(i.amount - COALESCE(p.paid_amount, 0), 0) AS balance
            FROM finance_invoices i
            LEFT JOIN (
                SELECT invoice_id, SUM(amount) AS paid_amount
                FROM finance_payments
                WHERE status = 'RECONCILED' AND invoice_id IS NOT NULL
                GROUP BY invoice_id
            ) p ON p.invoice_id = i.id
            WHERE i.organisation_id = :organisation_id
            ORDER BY i.issued_at DESC, i.created_at DESC
            LIMIT 1000
        ");
        $invoiceQuery->execute([":organisation_id" => $organisationId]);
        $invoices = $invoiceQuery->fetchAll(PDO::FETCH_ASSOC);
        foreach ($invoices as &$invoice) {
            foreach (["amount", "paid_amount", "balance"] as $field) $invoice[$field] = (float) $invoice[$field];
            $invoice["display_status"] = $invoice["status"] === "VOID"
                ? "Void"
                : ($invoice["balance"] <= 0 ? "Paid" : ($invoice["paid_amount"] > 0 ? "Partially paid" : ($invoice["due_at"] < date("Y-m-d") ? "Overdue" : "Issued")));
            $invoice["items"] = [];
        }
        unset($invoice);

        $invoiceIds = array_column($invoices, "id");
        if ($invoiceIds) {
            $placeholders = implode(",", array_fill(0, count($invoiceIds), "?"));
            $itemQuery = $conn->prepare("SELECT invoice_id, charge_name, unit_basis, container_size, unit_quantity, unit_rate, amount, shipment_reference, bill_of_lading, container_no FROM finance_invoice_items WHERE invoice_id IN ($placeholders) ORDER BY created_at, container_no");
            $itemQuery->execute($invoiceIds);
            $itemsByInvoice = [];
            foreach ($itemQuery->fetchAll(PDO::FETCH_ASSOC) as $item) {
                foreach (["unit_quantity", "unit_rate", "amount"] as $field) $item[$field] = (float) $item[$field];
                $itemsByInvoice[(string) $item["invoice_id"]][] = $item;
            }
            foreach ($invoices as &$invoice) $invoice["items"] = $itemsByInvoice[(string) $invoice["id"]] ?? [];
            unset($invoice);
        }

        $paymentQuery = $conn->prepare("
            SELECT p.id, p.payment_reference, p.receipt_number, p.invoice_id,
                   i.invoice_number, p.credit_application_id, ct.name AS credit_tier_name,
                   p.amount, p.currency, p.method, p.bank_reference,
                   (p.proof_of_payment IS NOT NULL AND p.proof_of_payment <> '') AS proof_available,
                   p.status, p.received_at, p.created_at
            FROM finance_payments p
            LEFT JOIN finance_invoices i ON i.id = p.invoice_id AND i.organisation_id = p.organisation_id
            LEFT JOIN credit_applications ca ON ca.id = p.credit_application_id AND ca.organisation_id = p.organisation_id
            LEFT JOIN finance_credit_tiers ct ON ct.id = ca.credit_tier_id
            WHERE p.organisation_id = :organisation_id
            ORDER BY p.received_at DESC, p.created_at DESC
            LIMIT 1000
        ");
        $paymentQuery->execute([":organisation_id" => $organisationId]);
        $payments = $paymentQuery->fetchAll(PDO::FETCH_ASSOC);
        foreach ($payments as &$payment) {
            $payment["amount"] = (float) $payment["amount"];
            $payment["proof_available"] = (bool) $payment["proof_available"];
        }
        unset($payment);

        if (!empty($my_details->access_control_enabled)) {
            $canViewInvoices = access_control_has_page_permission($conn, $my_details, "portal.invoices", "view")
                || access_control_has_page_permission($conn, $my_details, "portal.payments", "view")
                || access_control_has_page_permission($conn, $my_details, "portal.statement", "view");
            $canViewPayments = access_control_has_page_permission($conn, $my_details, "portal.payments", "view")
                || access_control_has_page_permission($conn, $my_details, "portal.statement", "view");
            if (!$canViewInvoices) $invoices = [];
            if (!$canViewPayments) $payments = [];
        }

        $gateway = finance_integration_credentials("payment_gateway");
        $gatewayCredentials = $gateway["credentials"];
        $cardEnabled = $gateway["enabled"] && trim((string) ($gatewayCredentials["private_key"] ?? "")) !== "" && trim((string) ($gatewayCredentials["public_key"] ?? "")) !== "";
        $bankAccounts = finance_bank_accounts($conn);
        finance_reply(false, "Organisation finance ledger loaded.", [
            "invoices" => $invoices,
            "payments" => $payments,
            "payment_options" => [
                "bank_transfer_enabled" => true,
                "card_enabled" => $cardEnabled,
                "flutterwave_public_key" => $cardEnabled ? (string) $gatewayCredentials["public_key"] : ""
            ],
            "bank_accounts" => $bankAccounts
        ]);
    } catch (Throwable $e) {
        error_log("Portal finance ledger load failed: " . $e->getMessage());
        finance_reply(true, "Could not load the organisation finance ledger.", null, 500);
    }
}

if ($method !== "POST") {
    header("Allow: GET, POST");
    finance_reply(true, "Method not allowed.", null, 405);
}

$invoiceId = trim((string) ($_POST["invoice_id"] ?? ""));
$creditApplicationId = trim((string) ($_POST["credit_application_id"] ?? ""));
$amountRaw = trim((string) ($_POST["amount"] ?? ""));
$paymentMethod = strtoupper(trim((string) ($_POST["method"] ?? "")));
$bankReference = trim((string) ($_POST["bank_reference"] ?? ""));
$receivedAtRaw = trim((string) ($_POST["received_at"] ?? ""));
$allowedMethods = ["BANK_TRANSFER"];
$receivedAt = $receivedAtRaw === "" ? new DateTime() : DateTime::createFromFormat("!Y-m-d\\TH:i", $receivedAtRaw);

if (($invoiceId === "") === ($creditApplicationId === "") || !is_numeric($amountRaw) || !is_finite((float) $amountRaw) || (float) $amountRaw <= 0 || (float) $amountRaw > 99999999999999.99 || !in_array($paymentMethod, $allowedMethods, true) || !$receivedAt || $receivedAt->format("Y-m-d\\TH:i") !== $receivedAtRaw || $bankReference === "" || strlen($bankReference) > 150) {
    finance_reply(true, "Select one invoice or approved credit application, enter the transfer reference and time, and upload proof of payment.", null, 422);
}

$proofPath = null;
try {
    if (!isset($_FILES["proof_of_payment"]) || !is_array($_FILES["proof_of_payment"])) finance_reply(true, "Upload proof of payment for this bank transfer.", null, 422);
    finance_expire_stale_flutterwave_payments($conn);
    $conn->beginTransaction();
    $invoiceNumber = null;
    $creditTierName = null;
    $invoice = null;
    if ($creditApplicationId !== "") {
        $applicationQuery = $conn->prepare("SELECT a.id, a.requested_limit, a.status, t.name AS tier_name FROM credit_applications a LEFT JOIN finance_credit_tiers t ON t.id = a.credit_tier_id WHERE a.id = :id AND a.organisation_id = :organisation_id LIMIT 1 FOR UPDATE");
        $applicationQuery->execute([":id" => $creditApplicationId, ":organisation_id" => $organisationId]);
        $application = $applicationQuery->fetch(PDO::FETCH_ASSOC);
        if (!$application || $application["status"] !== "APPROVED") finance_abort("Choose an approved credit application belonging to your organisation.");
        $reservedQuery = $conn->prepare("SELECT COALESCE(SUM(amount), 0) FROM finance_payments WHERE credit_application_id = :application_id AND status IN ('PENDING', 'RECONCILED')");
        $reservedQuery->execute([":application_id" => $creditApplicationId]);
        if ((float) $amountRaw > (float) $application["requested_limit"] - (float) $reservedQuery->fetchColumn() + 0.00001) finance_abort("The payment exceeds this credit application's remaining balance, including transfers awaiting review.");
        $creditTierName = (string) ($application["tier_name"] ?? "Approved credit");
    } else {
        $invoiceQuery = $conn->prepare("SELECT invoice_number, amount, currency FROM finance_invoices WHERE id = :id AND organisation_id = :organisation_id AND status = 'ISSUED' LIMIT 1 FOR UPDATE");
        $invoiceQuery->execute([":id" => $invoiceId, ":organisation_id" => $organisationId]);
        $invoice = $invoiceQuery->fetch(PDO::FETCH_ASSOC);
        if (!$invoice) finance_abort("Select an open invoice belonging to your organisation.");
        if (strtoupper((string) $invoice["currency"]) !== "NGN") finance_abort("Bank transfers are currently accepted for NGN invoices only.");
        $reservedQuery = $conn->prepare("SELECT COALESCE(SUM(amount), 0) FROM finance_payments WHERE invoice_id = :invoice_id AND status IN ('PENDING', 'RECONCILED')");
        $reservedQuery->execute([":invoice_id" => $invoiceId]);
        if ((float) $amountRaw > (float) $invoice["amount"] - (float) $reservedQuery->fetchColumn() + 0.00001) finance_abort("The remittance exceeds the invoice balance, including receipts awaiting review.");
        $invoiceNumber = $invoice["invoice_number"];
    }

    if ($bankReference !== "") {
        $referenceQuery = $conn->prepare("SELECT 1 FROM finance_payments WHERE bank_reference = :reference LIMIT 1");
        $referenceQuery->execute([":reference" => $bankReference]);
        if ($referenceQuery->fetchColumn()) finance_abort("This bank or payment reference has already been submitted.", 409);
    }

    $proofPath = finance_store_payment_proof($_FILES["proof_of_payment"]);
    $id = finance_uuid();
    $paymentReference = "TRN-PAY-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(3)));
    $receiptNumber = "TRN-RCP-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(3)));
    $amount = number_format((float) $amountRaw, 2, ".", "");
    $status = "PENDING";
    $insert = $conn->prepare("INSERT INTO finance_payments (id, payment_reference, receipt_number, organisation_id, invoice_id, credit_application_id, amount, currency, method, bank_reference, proof_of_payment, status, received_at, created_by) VALUES (:id, :payment_reference, :receipt_number, :organisation_id, :invoice_id, :credit_application_id, :amount, :currency, :method, :bank_reference, :proof_of_payment, :status, :received_at, :created_by)");
    $insert->execute([
        ":id" => $id,
        ":payment_reference" => $paymentReference,
        ":receipt_number" => $receiptNumber,
        ":organisation_id" => $organisationId,
        ":invoice_id" => $invoiceId === "" ? null : $invoiceId,
        ":credit_application_id" => $creditApplicationId === "" ? null : $creditApplicationId,
        ":amount" => $amount,
        ":currency" => $creditApplicationId !== "" ? "NGN" : strtoupper((string) $invoice["currency"]),
        ":method" => $paymentMethod,
        ":bank_reference" => $bankReference === "" ? null : $bankReference,
        ":proof_of_payment" => $proofPath,
        ":status" => $status,
        ":received_at" => $receivedAt->format("Y-m-d H:i:s"),
        ":created_by" => $actorId
    ]);
    finance_audit($conn, $actorId, "PORTAL_REMITTANCE_SUBMITTED", "FINANCE_PAYMENT", $id, $paymentReference, [], ["invoice_id" => $invoiceId ?: null, "invoice_number" => $invoiceNumber, "credit_application_id" => $creditApplicationId ?: null, "credit_tier_name" => $creditTierName, "amount" => $amount, "status" => $status]);
    $conn->commit();
    finance_reply(false, "Bank transfer proof submitted. A terminal finance operator must approve the payment.", ["id" => $id, "payment_reference" => $paymentReference, "receipt_number" => $receiptNumber, "status" => $status], 201);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    if ($proofPath !== null) {
        $proofFile = dirname(__DIR__, 2) . "/uploads/" . $proofPath;
        if (is_file($proofFile)) @unlink($proofFile);
    }
    error_log("Portal remittance submission failed: " . $e->getMessage());
    if ($e instanceof InvalidArgumentException) finance_reply(true, $e->getMessage(), null, 422);
    finance_reply(true, "Could not submit this remittance. Check the details and try again.", null, 500);
}
