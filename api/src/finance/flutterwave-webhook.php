<?php

define("FINANCE_WEBHOOK_REQUEST", true);
require_once __DIR__ . "/flutterwave.php";

header("Content-Type: application/json; charset=utf-8");
header("Cache-Control: no-store");
if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    http_response_code(405);
    header("Allow: POST");
    echo json_encode(["error" => true, "message" => "Method not allowed."]);
    exit;
}

try {
    $config = finance_flutterwave_config($conn, false);
    $receivedHash = (string) ($_SERVER["HTTP_VERIF_HASH"] ?? "");
    if ($config["webhook_secret"] === "" || $receivedHash === "" || !hash_equals($config["webhook_secret"], $receivedHash)) {
        http_response_code(401);
        echo json_encode(["error" => true, "message" => "Invalid webhook signature."]);
        exit;
    }
    $payload = json_decode((string) file_get_contents("php://input"), true);
    $data = is_array($payload) ? ($payload["data"] ?? []) : [];
    $paymentReference = trim((string) ($data["tx_ref"] ?? ""));
    $transactionId = trim((string) ($data["id"] ?? ""));
    if ($paymentReference === "" || $transactionId === "") {
        http_response_code(400);
        echo json_encode(["error" => true, "message" => "Transaction reference is missing."]);
        exit;
    }
    finance_settle_flutterwave_payment($conn, $paymentReference, $transactionId);
    http_response_code(200);
    echo json_encode(["status" => "ok"]);
} catch (InvalidArgumentException $e) {
    http_response_code(422);
    echo json_encode(["error" => true, "message" => "Transaction verification failed."]);
} catch (Throwable $e) {
    error_log("Flutterwave webhook processing failed: " . $e->getMessage());
    http_response_code(503);
    echo json_encode(["error" => true, "message" => "Webhook processing failed; retry delivery."]);
}
