<?php

require_once __DIR__ . "/common.php";

function finance_flutterwave_config(bool $requireEnabled = true): array
{
    $config = finance_integration_credentials("payment_gateway");
    $credentials = $config["credentials"];
    $privateKey = trim((string) ($credentials["private_key"] ?? ""));
    $publicKey = trim((string) ($credentials["public_key"] ?? ""));
    if (($requireEnabled && !$config["enabled"]) || $privateKey === "" || $publicKey === "") {
        throw new RuntimeException("Flutterwave card payments are not configured.");
    }
    return [
        "private_key" => $privateKey,
        "public_key" => $publicKey,
        "webhook_secret" => trim((string) ($credentials["webhook_secret"] ?? ""))
    ];
}

function finance_flutterwave_request(string $method, string $path, string $privateKey, ?array $body = null): array
{
    if (!function_exists("curl_init")) throw new RuntimeException("The server does not have cURL enabled for Flutterwave payments.");
    $handle = curl_init("https://api.flutterwave.com/v3" . $path);
    curl_setopt_array($handle, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CUSTOMREQUEST => strtoupper($method),
        CURLOPT_HTTPHEADER => ["Authorization: Bearer " . $privateKey, "Content-Type: application/json", "Accept: application/json"],
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2
    ]);
    if ($body !== null) curl_setopt($handle, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
    $response = curl_exec($handle);
    $status = (int) curl_getinfo($handle, CURLINFO_HTTP_CODE);
    $curlError = curl_error($handle);
    curl_close($handle);
    if (!is_string($response) || $response === "") throw new RuntimeException("Flutterwave request failed: " . ($curlError !== "" ? $curlError : "empty response"));
    $decoded = json_decode($response, true);
    if (!is_array($decoded) || $status < 200 || $status >= 300 || ($decoded["status"] ?? "") !== "success") {
        error_log("Flutterwave API request failed with HTTP " . $status . " at " . $path . ".");
        throw new RuntimeException("Flutterwave could not complete this payment request.");
    }
    return $decoded;
}

function finance_settle_flutterwave_payment(PDO $conn, string $paymentReference, string $transactionId, ?string $organisationId = null): array
{
    if (!preg_match('/^[0-9]{1,30}$/', $transactionId)) throw new InvalidArgumentException("Flutterwave returned an invalid transaction ID.");
    $config = finance_flutterwave_config(false);
    finance_expire_stale_flutterwave_payments($conn);
    $paymentQuery = $conn->prepare("SELECT id, payment_reference, receipt_number, organisation_id, invoice_id, credit_application_id, amount, currency, method, status, provider_transaction_id, created_by FROM finance_payments WHERE payment_reference = :reference LIMIT 1");
    $paymentQuery->execute([":reference" => $paymentReference]);
    $payment = $paymentQuery->fetch(PDO::FETCH_ASSOC);
    if (!$payment || $payment["method"] !== "CARD" || ($organisationId !== null && !hash_equals((string) $payment["organisation_id"], $organisationId))) {
        throw new InvalidArgumentException("This Flutterwave payment reference is invalid.");
    }
    if ($payment["status"] === "RECONCILED") {
        if ((string) $payment["provider_transaction_id"] !== $transactionId) throw new InvalidArgumentException("This payment was already confirmed with a different transaction.");
        return ["payment_reference" => $paymentReference, "receipt_number" => $payment["receipt_number"], "status" => "RECONCILED"];
    }
    if (!in_array($payment["status"], ["PENDING", "FAILED"], true)) throw new InvalidArgumentException("This payment is no longer awaiting confirmation.");

    if (!function_exists("verify_flutterwave")) throw new RuntimeException("Flutterwave verification helper is unavailable.");
    $verification = verify_flutterwave($paymentReference, $transactionId, (float) $payment["amount"]);
    if (!is_array($verification) || ($verification["status"] ?? false) !== true) {
        throw new InvalidArgumentException((string) ($verification["message"] ?? "Flutterwave could not verify this payment."));
    }
    $verified = $verification["data"] ?? null;
    $expectedAmount = (int) round((float) $payment["amount"] * 100);
    $receivedAmount = is_array($verified) ? (int) round((float) ($verified["amount"] ?? 0) * 100) : 0;
    if (!is_array($verified)
        || strtolower((string) ($verified["status"] ?? "")) !== "successful"
        || !hash_equals((string) $paymentReference, (string) ($verified["tx_ref"] ?? ""))
        || strtoupper((string) ($verified["currency"] ?? "")) !== strtoupper((string) $payment["currency"])
        || $receivedAmount !== $expectedAmount
        || (string) ($verified["id"] ?? "") !== $transactionId) {
        throw new InvalidArgumentException("Flutterwave could not verify this payment against its amount and reference.");
    }

    $conn->beginTransaction();
    try {
        $lockPayment = $conn->prepare("SELECT id, payment_reference, receipt_number, organisation_id, invoice_id, credit_application_id, amount, currency, method, status, provider_transaction_id, created_by FROM finance_payments WHERE id = :id FOR UPDATE");
        $lockPayment->execute([":id" => $payment["id"]]);
        $locked = $lockPayment->fetch(PDO::FETCH_ASSOC);
        if (!$locked || $locked["method"] !== "CARD") throw new RuntimeException("The payment record changed before it could be approved.");
        if ($locked["status"] === "RECONCILED") {
            if ((string) $locked["provider_transaction_id"] !== $transactionId) throw new RuntimeException("This payment was already confirmed with a different transaction.");
            $conn->commit();
            return ["payment_reference" => $paymentReference, "receipt_number" => $locked["receipt_number"], "status" => "RECONCILED"];
        }
        if (!in_array($locked["status"], ["PENDING", "FAILED"], true) || (!$locked["invoice_id"] && !$locked["credit_application_id"]) || ($locked["invoice_id"] && $locked["credit_application_id"])) throw new RuntimeException("This payment is no longer awaiting settlement.");

        if ($locked["credit_application_id"]) {
            $applicationQuery = $conn->prepare("SELECT id, organisation_id, requested_limit, status FROM credit_applications WHERE id = :id FOR UPDATE");
            $applicationQuery->execute([":id" => $locked["credit_application_id"]]);
            $application = $applicationQuery->fetch(PDO::FETCH_ASSOC);
            if (!$application || $application["status"] !== "APPROVED" || !hash_equals((string) $application["organisation_id"], (string) $locked["organisation_id"]) || strtoupper((string) $locked["currency"]) !== "NGN") throw new RuntimeException("The approved credit application is unavailable for settlement.");
            $reservedQuery = $conn->prepare("SELECT COALESCE(SUM(amount), 0) FROM finance_payments WHERE credit_application_id = :application_id AND status IN ('PENDING', 'RECONCILED') AND id <> :payment_id");
            $reservedQuery->execute([":application_id" => $locked["credit_application_id"], ":payment_id" => $locked["id"]]);
            if ((float) $locked["amount"] > (float) $application["requested_limit"] - (float) $reservedQuery->fetchColumn() + 0.00001) throw new RuntimeException("The verified payment exceeds the remaining credit application balance.");
        } else {
            $invoiceQuery = $conn->prepare("SELECT id, organisation_id, amount, currency, status FROM finance_invoices WHERE id = :id FOR UPDATE");
            $invoiceQuery->execute([":id" => $locked["invoice_id"]]);
            $invoice = $invoiceQuery->fetch(PDO::FETCH_ASSOC);
            if (!$invoice || $invoice["status"] !== "ISSUED" || !hash_equals((string) $invoice["organisation_id"], (string) $locked["organisation_id"]) || strtoupper((string) $invoice["currency"]) !== strtoupper((string) $locked["currency"])) throw new RuntimeException("The invoice is unavailable for settlement.");
            $reservedQuery = $conn->prepare("SELECT COALESCE(SUM(amount), 0) FROM finance_payments WHERE invoice_id = :invoice_id AND status IN ('PENDING', 'RECONCILED') AND id <> :payment_id");
            $reservedQuery->execute([":invoice_id" => $locked["invoice_id"], ":payment_id" => $locked["id"]]);
            if ((float) $locked["amount"] > (float) $invoice["amount"] - (float) $reservedQuery->fetchColumn() + 0.00001) throw new RuntimeException("The verified payment exceeds the remaining invoice balance.");
        }

        $update = $conn->prepare("UPDATE finance_payments SET status = 'RECONCILED', provider_transaction_id = :transaction_id, received_at = CURRENT_TIMESTAMP WHERE id = :id AND status IN ('PENDING', 'FAILED')");
        $update->execute([":transaction_id" => $transactionId, ":id" => $locked["id"]]);
        if ($update->rowCount() !== 1) throw new RuntimeException("The payment was already processed.");
        if ($locked["invoice_id"]) finance_apply_storage_invoice_payment($conn, (string) $locked["invoice_id"], (float) $locked["amount"], $paymentReference, (string) $locked["organisation_id"], "Flutterwave transaction verified");
        finance_audit($conn, (string) $locked["created_by"], "FLUTTERWAVE_PAYMENT_VERIFIED", "FINANCE_PAYMENT", (string) $locked["id"], $paymentReference, ["status" => "PENDING"], ["status" => "RECONCILED", "provider_transaction_id" => $transactionId, "credit_application_id" => $locked["credit_application_id"]]);
        $conn->commit();
        return ["payment_reference" => $paymentReference, "receipt_number" => $locked["receipt_number"], "status" => "RECONCILED"];
    } catch (Throwable $e) {
        if ($conn->inTransaction()) $conn->rollBack();
        throw $e;
    }
}
