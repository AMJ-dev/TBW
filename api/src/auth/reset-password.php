<?php

require_once dirname(__DIR__, 2) . "/include/conn.php";
require_once dirname(__DIR__, 2) . "/include/rate-limit/non-auth.php";

$reply = static function (bool $error, string $message, ?array $code = null, int $status = 200): void {
    http_response_code($status);
    echo json_encode(["status" => $status, "error" => $error, "success" => !$error, "message" => $message, "data" => $error ? $message : true, "code" => $code]);
    exit;
};

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    $reply(true, "Method not allowed.", null, 405);
}

$token = trim((string)($_POST["token"] ?? ""));
$password = (string)($_POST["password"] ?? "");
if (!preg_match("/^[a-f0-9]{64}$/i", $token)) $reply(true, "This password reset link is invalid or has expired.", null, 404);
if (strlen($password) < 12 || strlen($password) > 256 || !preg_match("/[A-Z]/", $password) || !preg_match("/[a-z]/", $password) || !preg_match("/[0-9]/", $password) || !preg_match("/[^A-Za-z0-9]/", $password)) {
    $reply(true, "Use at least 12 characters with an uppercase letter, lowercase letter, number, and symbol.", null, 422);
}

try {
    $conn->beginTransaction();
    $stmt = $conn->prepare("SELECT id, user_id, email FROM password_resets WHERE token_hash = :token_hash AND used_at IS NULL AND revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP() LIMIT 1 FOR UPDATE");
    $stmt->execute([":token_hash" => hash("sha256", $token)]);
    $reset = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$reset) {
        $conn->rollBack();
        $reply(true, "This password reset link is invalid or has expired.", null, 404);
    }

    $hash = password_hash($password, PASSWORD_DEFAULT);
    $update = $conn->prepare("UPDATE users SET password_hash = :password_hash, password_changed_at = CURRENT_TIMESTAMP() WHERE id = :user_id AND account_status = 'active'");
    $update->execute([":password_hash" => $hash, ":user_id" => $reset["user_id"]]);
    if ($update->rowCount() !== 1) {
        $conn->rollBack();
        $reply(true, "This account cannot reset its password right now.", null, 409);
    }
    $used = $conn->prepare("UPDATE password_resets SET used_at = CURRENT_TIMESTAMP() WHERE id = :id");
    $used->execute([":id" => $reset["id"]]);
    $revokeOthers = $conn->prepare("UPDATE password_resets SET revoked_at = CURRENT_TIMESTAMP() WHERE user_id = :user_id AND id <> :id AND used_at IS NULL AND revoked_at IS NULL");
    $revokeOthers->execute([":user_id" => $reset["user_id"], ":id" => $reset["id"]]);
    $sessions = $conn->prepare("UPDATE sessions SET revoked_at = CURRENT_TIMESTAMP(), revoked_reason = 'password_reset' WHERE user_id = :user_id AND revoked_at IS NULL");
    $sessions->execute([":user_id" => $reset["user_id"]]);
    $audit = $conn->prepare("INSERT INTO activity_logs (id, actor_id, category, action, entity_type, entity_id, entity_reference, description, ip_address, user_agent) VALUES (:id, :actor, 'AUTHENTICATION', 'PASSWORD_RESET_COMPLETED', 'USER', :entity, :reference, 'Password reset completed; active sessions revoked.', :ip, :agent)");
    $bytes = bin2hex(random_bytes(16));
    $auditId = substr($bytes, 0, 8) . "-" . substr($bytes, 8, 4) . "-" . substr($bytes, 12, 4) . "-" . substr($bytes, 16, 4) . "-" . substr($bytes, 20);
    $audit->execute([":id" => $auditId, ":actor" => $reset["user_id"], ":entity" => $reset["user_id"], ":reference" => $reset["user_id"], ":ip" => $_SERVER["REMOTE_ADDR"] ?? null, ":agent" => substr((string)($_SERVER["HTTP_USER_AGENT"] ?? ""), 0, 500)]);
    $conn->commit();
    $reply(false, "Your password has been updated. Sign in with your new password.");
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log("Password reset completion failed: " . $e->getMessage());
    $reply(true, "Could not update the password. Try again.", null, 500);
}
