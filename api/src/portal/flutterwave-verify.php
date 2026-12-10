<?php

require_once dirname(__DIR__) . "/finance/flutterwave.php";

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    finance_reply(true, "Method not allowed.", null, 405);
}
$organisationId = (string) ($my_details->organisation_id ?? "");
if (($my_details->account_type ?? "") !== "organisation" || $organisationId === "") finance_reply(true, "An active organisation account is required.", null, 403);

$paymentReference = trim((string) ($_POST["tx_ref"] ?? ""));
$transactionId = trim((string) ($_POST["transaction_id"] ?? ""));
if ($paymentReference === "" || strlen($paymentReference) > 40 || $transactionId === "") finance_reply(true, "Flutterwave transaction details are missing.", null, 422);

try {
    $result = finance_settle_flutterwave_payment($conn, $paymentReference, $transactionId, $organisationId);
    finance_reply(false, "Flutterwave payment verified and applied to the selected payment obligation.", $result);
} catch (InvalidArgumentException $e) {
    finance_reply(true, $e->getMessage(), null, 422);
} catch (Throwable $e) {
    error_log("Flutterwave payment verification failed for " . $paymentReference . ": " . $e->getMessage());
    finance_reply(true, "Flutterwave could not verify this payment yet. Retry payment verification.", null, 502);
}
