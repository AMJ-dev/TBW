<?php

require_once dirname(__DIR__, 2) . "/include/verify-user.php";

header("Content-Type: application/json; charset=utf-8");

$reply = static function (bool $error, string $message, $data = null, int $status = 200): void {
    http_response_code($status);
    echo json_encode([
        "status" => $status,
        "error" => $error,
        "success" => !$error,
        "message" => $message,
        "data" => $error ? $message : true,
        "code" => $data
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "GET") {
    header("Allow: GET");
    $reply(true, "Method not allowed.", null, 405);
}

$accountType = (string) ($my_details->account_type ?? "");
$actorId = (string) ($my_details->id ?? "");

try {
    if ($accountType === "system") {
        $query = $conn->query("
            SELECT a.id, a.category, a.action, a.entity_type, a.entity_reference,
                   a.description, a.severity, a.created_at
            FROM activity_logs a
            ORDER BY a.created_at DESC, a.id DESC
            LIMIT 12
        ");
    } elseif ($accountType === "organisation") {
        $organisationId = (string) ($my_details->organisation_id ?? "");
        if ($organisationId === "") {
            $reply(true, "Organisation activity access is required.", null, 403);
        }

        $query = $conn->prepare("
            SELECT a.id, a.category, a.action, a.entity_type, a.entity_reference,
                   a.description, a.severity, a.created_at
            FROM activity_logs a
            WHERE a.organisation_id = :organisation_id
               OR (a.actor_id = :actor_id AND (a.organisation_id IS NULL OR a.organisation_id = :actor_organisation_id))
            ORDER BY a.created_at DESC, a.id DESC
            LIMIT 12
        ");
        $query->execute([
            ":organisation_id" => $organisationId,
            ":actor_id" => $actorId,
            ":actor_organisation_id" => $organisationId
        ]);
    } else {
        $reply(true, "Account activity is not available for this account.", null, 403);
    }

    $reply(false, "Recent account activity loaded.", $query->fetchAll(PDO::FETCH_ASSOC));
} catch (Throwable $e) {
    error_log("Recent account activity load failed: " . $e->getMessage());
    $reply(true, "Could not load recent account activity.", null, 500);
}
