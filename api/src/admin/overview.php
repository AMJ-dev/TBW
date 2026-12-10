<?php

require_once dirname(__DIR__, 2) . "/include/verify-user.php";

header("Content-Type: application/json; charset=utf-8");

$reply = static function (bool $error, string $message, $code = null, int $status = 200): void {
    http_response_code($status);
    echo json_encode([
        "status" => $status,
        "error" => $error,
        "success" => !$error,
        "message" => $message,
        "data" => $error ? $message : true,
        "code" => $code
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "GET") {
    header("Allow: GET");
    $reply(true, "Method not allowed.", null, 405);
}

$isSystemAdmin = ($my_details->account_type ?? "") === "system" && (bool)($my_details->is_system_admin ?? false);
if (!$isSystemAdmin) {
    $reply(true, "System administration access is required.", null, 403);
}

try {
    $users = $conn->query("
        SELECT COUNT(*) AS total,
               COALESCE(SUM(account_status = 'active'), 0) AS active,
               COALESCE(SUM(account_status IN ('pending', 'pending_approval')), 0) AS pending
        FROM users
    ")->fetch(PDO::FETCH_ASSOC);
    $organisations = $conn->query("
        SELECT COUNT(*) AS total,
               COALESCE(SUM(verification_status = 'verified'), 0) AS verified,
               COALESCE(SUM(verification_status IN ('pending', 'under_review')), 0) AS pending
        FROM organisations
    ")->fetch(PDO::FETCH_ASSOC);
    $accessGroups = (int) $conn->query("SELECT COUNT(*) FROM access_groups WHERE scope = 'system'")->fetchColumn();
    $auditEvents = (int) $conn->query("SELECT COUNT(*) FROM activity_logs")->fetchColumn();

    $reply(false, "Administration overview loaded.", [
        "users" => [
            "total" => (int) $users["total"],
            "active" => (int) $users["active"],
            "pending" => (int) $users["pending"]
        ],
        "organisations" => [
            "total" => (int) $organisations["total"],
            "verified" => (int) $organisations["verified"],
            "pending" => (int) $organisations["pending"]
        ],
        "system_access_groups" => $accessGroups,
        "audit_events" => $auditEvents
    ]);
} catch (Throwable $e) {
    error_log("Administration overview load failed: " . $e->getMessage());
    $reply(true, "Could not load the administration overview.", null, 500);
}
