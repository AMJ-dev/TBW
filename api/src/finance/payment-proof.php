<?php

require_once __DIR__ . "/common.php";
finance_require_system_user();

$id = trim((string) ($_GET["id"] ?? ""));
if (!preg_match('/^[0-9a-f-]{36}$/i', $id)) finance_reply(true, "Invalid payment proof request.", null, 422);
try {
    $query = $conn->prepare("SELECT proof_of_payment, receipt_number FROM finance_payments WHERE id = :id LIMIT 1");
    $query->execute([":id" => $id]);
    $payment = $query->fetch(PDO::FETCH_ASSOC);
    $relativePath = (string) ($payment["proof_of_payment"] ?? "");
    if (!$payment || !preg_match('#^payment-proofs/[a-f0-9]{48}\.(pdf|jpg|png|webp)$#', $relativePath)) finance_reply(true, "Payment proof was not found.", null, 404);
    $file = dirname(__DIR__, 2) . "/uploads/" . $relativePath;
    if (!is_file($file)) finance_reply(true, "Payment proof was not found.", null, 404);
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file) ?: "application/octet-stream";
    header_remove("Content-Type");
    header("Content-Type: " . $mime);
    header("Content-Length: " . filesize($file));
    header("Content-Disposition: inline; filename=\"" . preg_replace('/[^a-zA-Z0-9._-]/', "_", (string) $payment["receipt_number"]) . "." . pathinfo($file, PATHINFO_EXTENSION) . "\"");
    header("X-Content-Type-Options: nosniff");
    header("Cache-Control: private, no-store");
    readfile($file);
    exit;
} catch (Throwable $e) {
    error_log("Payment proof download failed: " . $e->getMessage());
    finance_reply(true, "Could not load payment proof.", null, 500);
}
