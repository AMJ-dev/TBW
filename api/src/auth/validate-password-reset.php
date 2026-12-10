<?php

require_once dirname(__DIR__, 2) . "/include/conn.php";
require_once dirname(__DIR__, 2) . "/include/rate-limit/non-auth.php";

$reply = static function (bool $error, string $message, $code = null, int $status = 200): void {
    http_response_code($status);
    echo json_encode(["status" => $status, "error" => $error, "success" => !$error, "message" => $message, "data" => $error ? $message : true, "code" => $code]);
    exit;
};

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "GET") {
    header("Allow: GET");
    $reply(true, "Method not allowed.", null, 405);
}

$token = trim((string)($_GET["token"] ?? ""));
if (!preg_match("/^[a-f0-9]{64}$/i", $token)) $reply(true, "This password reset link is invalid or has expired.", null, 404);

try {
    $stmt = $conn->prepare("SELECT pr.email FROM password_resets pr INNER JOIN users u ON u.id = pr.user_id WHERE pr.token_hash = :token_hash AND pr.used_at IS NULL AND pr.revoked_at IS NULL AND pr.expires_at > CURRENT_TIMESTAMP() AND u.account_status = 'active' LIMIT 1");
    $stmt->execute([":token_hash" => hash("sha256", $token)]);
    $email = $stmt->fetchColumn();
    if (!$email) $reply(true, "This password reset link is invalid or has expired.", null, 404);
    $parts = explode("@", (string)$email, 2);
    $local = (string)($parts[0] ?? "");
    $masked = ($local === "" ? "" : substr($local, 0, 1) . str_repeat("•", min(8, max(3, strlen($local) - 1)))) . "@" . ($parts[1] ?? "");
    $reply(false, "Reset link is valid.", ["email" => $masked]);
} catch (Throwable $e) {
    error_log("Password reset validation failed: " . $e->getMessage());
    $reply(true, "Could not validate this reset link.", null, 500);
}
