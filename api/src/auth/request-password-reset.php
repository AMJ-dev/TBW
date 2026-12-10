<?php

require_once dirname(__DIR__, 2) . "/include/conn.php";
require_once dirname(__DIR__, 2) . "/include/rate-limit/non-auth.php";

$reply = static function (bool $error, string $message, int $status = 200): void {
    http_response_code($status);
    echo json_encode(["status" => $status, "error" => $error, "success" => !$error, "message" => $message, "data" => $error ? $message : true, "code" => null]);
    exit;
};

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    $reply(true, "Method not allowed.", 405);
}

$email = strtolower(trim((string)($_POST["email"] ?? "")));
if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $reply(true, "Enter a valid account email address.", 422);
}

$genericMessage = "If an active account uses that email, a password reset link will be sent.";
try {
    $userStmt = $conn->prepare("SELECT id, full_name, email FROM users WHERE email = :email AND account_status = 'active' LIMIT 1");
    $userStmt->execute([":email" => $email]);
    $user = $userStmt->fetch(PDO::FETCH_ASSOC);
    if (!$user) $reply(false, $genericMessage);

    $recentStmt = $conn->prepare("SELECT COUNT(*) FROM password_resets WHERE user_id = :user_id AND created_at > DATE_SUB(CURRENT_TIMESTAMP(), INTERVAL 2 MINUTE)");
    $recentStmt->execute([":user_id" => $user["id"]]);
    if ((int)$recentStmt->fetchColumn() >= 2) $reply(false, $genericMessage);

    $token = bin2hex(random_bytes(32));
    $tokenHash = hash("sha256", $token);
    $idBytes = random_bytes(16);
    $idBytes[6] = chr((ord($idBytes[6]) & 0x0f) | 0x40);
    $idBytes[8] = chr((ord($idBytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($idBytes);
    $id = substr($hex, 0, 8) . "-" . substr($hex, 8, 4) . "-" . substr($hex, 12, 4) . "-" . substr($hex, 16, 4) . "-" . substr($hex, 20);

    $conn->beginTransaction();
    $revoke = $conn->prepare("UPDATE password_resets SET revoked_at = CURRENT_TIMESTAMP() WHERE user_id = :user_id AND used_at IS NULL AND revoked_at IS NULL");
    $revoke->execute([":user_id" => $user["id"]]);
    $insert = $conn->prepare("INSERT INTO password_resets (id, user_id, token_hash, email, ip_address, user_agent, expires_at) VALUES (:id, :user_id, :token_hash, :email, :ip, :agent, DATE_ADD(CURRENT_TIMESTAMP(), INTERVAL 30 MINUTE))");
    $insert->execute([
        ":id" => $id,
        ":user_id" => $user["id"],
        ":token_hash" => $tokenHash,
        ":email" => $user["email"],
        ":ip" => $_SERVER["REMOTE_ADDR"] ?? null,
        ":agent" => substr((string)($_SERVER["HTTP_USER_AGENT"] ?? ""), 0, 500)
    ]);
    $conn->commit();

    $resetUrl = rtrim((string)$baseURL, "/") . "/reset-password?token=" . rawurlencode($token);
    $safeName = htmlspecialchars((string)$user["full_name"], ENT_QUOTES | ENT_SUBSTITUTE, "UTF-8");
    $safeUrl = htmlspecialchars($resetUrl, ENT_QUOTES | ENT_SUBSTITUTE, "UTF-8");
    $message = "<p>Hello " . $safeName . ",</p><p>A password reset was requested for your TRÏNŪ account. This secure link expires in 30 minutes.</p><p><a href=\"" . $safeUrl . "\">Set a new password</a></p><p>If you did not request this, you can ignore this message. Your current password remains unchanged.</p>";

    ob_start();
    try {
        $sent = send_email((string)$user["email"], (string)$user["full_name"], "Reset your TRÏNŪ account password", $message);
        $mailOutput = (string)ob_get_clean();
    } catch (Throwable $e) {
        $sent = false;
        $mailOutput = (string)ob_get_clean();
        error_log("Password reset email failed: " . $e->getMessage());
    }
    if (!$sent) {
        $revokeToken = $conn->prepare("UPDATE password_resets SET revoked_at = CURRENT_TIMESTAMP() WHERE id = :id");
        $revokeToken->execute([":id" => $id]);
        if ($mailOutput !== "") error_log("Password reset email output was suppressed.");
    }
    $reply(false, $genericMessage);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log("Password reset request failed: " . $e->getMessage());
    $reply(false, $genericMessage);
}
