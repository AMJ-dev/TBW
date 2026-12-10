<?php

require_once dirname(__DIR__) . "/finance/flutterwave.php";

header("Content-Type: application/json; charset=utf-8");
if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    finance_reply(true, "Method not allowed.", null, 405);
}

$organisationId = (string) ($my_details->organisation_id ?? "");
$actorId = (string) ($my_details->id ?? "");
if (($my_details->account_type ?? "") !== "organisation" || $organisationId === "" || $actorId === "") finance_reply(true, "An active organisation account is required.", null, 403);

$invoiceId = trim((string) ($_POST["invoice_id"] ?? ""));
$creditApplicationId = trim((string) ($_POST["credit_application_id"] ?? ""));
$amountRaw = trim((string) ($_POST["amount"] ?? ""));
$txRef = trim((string) ($_POST["tx_ref"] ?? ""));
if (($invoiceId === "") === ($creditApplicationId === "") || (($invoiceId !== "" && !preg_match('/^[0-9a-f-]{36}$/i', $invoiceId)) || ($creditApplicationId !== "" && !preg_match('/^[0-9a-f-]{36}$/i', $creditApplicationId))) || !preg_match('/^[A-Za-z0-9_-]{1,40}$/', $txRef) || !is_numeric($amountRaw) || !is_finite((float) $amountRaw) || (float) $amountRaw <= 0 || (float) $amountRaw > 99999999999999.99) {
    finance_reply(true, "Select one invoice or approved credit application and enter a valid payment amount.", null, 422);
}

try {
    $gateway = finance_flutterwave_config(true);
    $customerQuery = $conn->prepare("SELECT o.organisation_name, u.email, u.full_name, u.phone FROM organisations o INNER JOIN users u ON u.id = :user_id WHERE o.id = :organisation_id AND o.verification_status = 'verified' LIMIT 1");
    $customerQuery->execute([":user_id" => $actorId, ":organisation_id" => $organisationId]);
    $customer = $customerQuery->fetch(PDO::FETCH_ASSOC);
    if (!$customer || filter_var((string) $customer["email"], FILTER_VALIDATE_EMAIL) === false) finance_reply(true, "A valid user email address is required for card payment.", null, 422);

    finance_expire_stale_flutterwave_payments($conn);
    $conn->beginTransaction();
    $invoice = null;
    $creditTierName = null;
    if ($creditApplicationId !== "") {
        $applicationQuery = $conn->prepare("SELECT a.id, a.requested_limit, a.status, t.name AS tier_name FROM credit_applications a LEFT JOIN finance_credit_tiers t ON t.id = a.credit_tier_id WHERE a.id = :id AND a.organisation_id = :organisation_id LIMIT 1 FOR UPDATE");
        $applicationQuery->execute([":id" => $creditApplicationId, ":organisation_id" => $organisationId]);
        $application = $applicationQuery->fetch(PDO::FETCH_ASSOC);
        if (!$application || $application["status"] !== "APPROVED") finance_abort("Choose an approved credit application belonging to your organisation.");
        $reservedQuery = $conn->prepare("SELECT COALESCE(SUM(amount), 0) FROM finance_payments WHERE credit_application_id = :application_id AND status IN ('PENDING', 'RECONCILED')");
        $reservedQuery->execute([":application_id" => $creditApplicationId]);
        $available = (float) $application["requested_limit"] - (float) $reservedQuery->fetchColumn();
        if ((float) $amountRaw > $available + 0.00001) finance_abort("The payment exceeds this credit application's remaining balance, including transfers awaiting review.");
        $creditTierName = (string) ($application["tier_name"] ?? "Approved credit");
    } else {
        $invoiceQuery = $conn->prepare("SELECT id, invoice_number, amount, currency FROM finance_invoices WHERE id = :id AND organisation_id = :organisation_id AND status = 'ISSUED' LIMIT 1 FOR UPDATE");
        $invoiceQuery->execute([":id" => $invoiceId, ":organisation_id" => $organisationId]);
        $invoice = $invoiceQuery->fetch(PDO::FETCH_ASSOC);
        if (!$invoice) finance_abort("Select an open invoice belonging to your organisation.");
        if (strtoupper((string) $invoice["currency"]) !== "NGN") finance_abort("Flutterwave card payments are currently available for NGN invoices only.");
        $reservedQuery = $conn->prepare("SELECT COALESCE(SUM(amount), 0) FROM finance_payments WHERE invoice_id = :invoice_id AND status IN ('PENDING', 'RECONCILED')");
        $reservedQuery->execute([":invoice_id" => $invoiceId]);
        $available = (float) $invoice["amount"] - (float) $reservedQuery->fetchColumn();
        if ((float) $amountRaw > $available + 0.00001) finance_abort("The payment exceeds the remaining invoice balance, including receipts awaiting review.");
    }
    $duplicateReference = $conn->prepare("SELECT 1 FROM finance_payments WHERE payment_reference = :reference LIMIT 1");
    $duplicateReference->execute([":reference" => $txRef]);
    if ($duplicateReference->fetchColumn()) finance_abort("This payment reference has already been used. Start the checkout again.", 409);

    $paymentId = finance_uuid();
    $paymentReference = $txRef;
    $receiptNumber = "TRN-RCP-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(6)));
    $amount = number_format((float) $amountRaw, 2, ".", "");
    $insert = $conn->prepare("INSERT INTO finance_payments (id, payment_reference, receipt_number, organisation_id, invoice_id, credit_application_id, amount, currency, method, status, received_at, created_by) VALUES (:id, :payment_reference, :receipt_number, :organisation_id, :invoice_id, :credit_application_id, :amount, :currency, 'CARD', 'PENDING', CURRENT_TIMESTAMP, :created_by)");
    $insert->execute([
        ":id" => $paymentId,
        ":payment_reference" => $paymentReference,
        ":receipt_number" => $receiptNumber,
        ":organisation_id" => $organisationId,
        ":invoice_id" => $invoiceId === "" ? null : $invoiceId,
        ":credit_application_id" => $creditApplicationId === "" ? null : $creditApplicationId,
        ":amount" => $amount,
        ":currency" => $creditApplicationId !== "" ? "NGN" : strtoupper((string) $invoice["currency"]),
        ":created_by" => $actorId
    ]);
    finance_audit($conn, $actorId, "FLUTTERWAVE_CHECKOUT_STARTED", "FINANCE_PAYMENT", $paymentId, $paymentReference, [], ["invoice_id" => $invoiceId ?: null, "credit_application_id" => $creditApplicationId ?: null, "credit_tier_name" => $creditTierName, "amount" => $amount, "currency" => $creditApplicationId !== "" ? "NGN" : $invoice["currency"], "status" => "PENDING"]);
    $conn->commit();
    finance_reply(false, "Secure Flutterwave checkout is ready.", [
        "payment_reference" => $paymentReference,
        "tx_ref" => $paymentReference,
        "public_key" => $gateway["public_key"],
        "amount" => (float) $amount,
        "currency" => "NGN"
    ], 201);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    if (isset($paymentId, $paymentReference)) {
        try {
            $fail = $conn->prepare("UPDATE finance_payments SET status = 'FAILED' WHERE id = :id AND status = 'PENDING'");
            $fail->execute([":id" => $paymentId]);
        } catch (Throwable $ignore) {
            error_log("Could not release failed Flutterwave checkout reservation.");
        }
    }
    error_log("Flutterwave checkout initiation failed: " . $e->getMessage());
    finance_reply(true, "Could not start secure card payment. Check the payment gateway configuration and retry.", null, 502);
}
