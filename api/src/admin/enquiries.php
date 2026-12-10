<?php

require_once dirname(__DIR__, 2) . "/include/verify-user.php";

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

$userId = (string)($my_details->id ?? "");
$isSystemAdmin = ($my_details->account_type ?? "") === "system" && (bool)($my_details->is_system_admin ?? false);
if ($userId === "" || !$isSystemAdmin) {
    $reply(true, "You do not have permission to access enquiry records.", null, 403);
}

$method = strtoupper((string)($_SERVER["REQUEST_METHOD"] ?? "GET"));
if ($method === "GET") {
    try {
        $status = strtoupper(trim((string)($_GET["status"] ?? "")));
        $allowed = ["NEW", "IN_PROGRESS", "RESPONDED", "CLOSED"];
        if ($status !== "" && !in_array($status, $allowed, true)) {
            $reply(true, "Invalid enquiry status filter.", null, 422);
        }
        $sql = "SELECT id, reference, contact_name, company_name, email, phone, enquiry_type, message, status, assigned_user_id, created_at, updated_at FROM terminal_enquiries";
        if ($status !== "") $sql .= " WHERE status = :status";
        $sql .= " ORDER BY created_at DESC LIMIT 500";
        $stmt = $conn->prepare($sql);
        if ($status !== "") $stmt->bindValue(":status", $status, PDO::PARAM_STR);
        $stmt->execute();
        $reply(false, "Enquiries loaded.", ["enquiries" => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
    } catch (Throwable $e) {
        error_log("Enquiry inbox load failed: " . $e->getMessage());
        $reply(true, "Could not load the enquiry inbox.", null, 500);
    }
}

if ($method === "POST") {
    $id = trim((string)($_POST["id"] ?? ""));
    $status = strtoupper(trim((string)($_POST["status"] ?? "")));
    $allowed = ["NEW", "IN_PROGRESS", "RESPONDED", "CLOSED"];
    if ($id === "" || !in_array($status, $allowed, true)) {
        $reply(true, "Choose an enquiry and a valid status.", null, 422);
    }

    try {
        $conn->beginTransaction();
        $select = $conn->prepare("SELECT reference, status FROM terminal_enquiries WHERE id = :id FOR UPDATE");
        $select->execute([":id" => $id]);
        $current = $select->fetch(PDO::FETCH_ASSOC);
        if (!$current) {
            $conn->rollBack();
            $reply(true, "Enquiry not found.", null, 404);
        }
        $update = $conn->prepare("UPDATE terminal_enquiries SET status = :status, assigned_user_id = CASE WHEN :assign_status = 'IN_PROGRESS' THEN :user_id ELSE assigned_user_id END WHERE id = :id");
        $update->execute([":status" => $status, ":assign_status" => $status, ":user_id" => $userId, ":id" => $id]);
        $logId = bin2hex(random_bytes(16));
        $logId = substr($logId, 0, 8) . "-" . substr($logId, 8, 4) . "-" . substr($logId, 12, 4) . "-" . substr($logId, 16, 4) . "-" . substr($logId, 20);
        $audit = $conn->prepare("INSERT INTO activity_logs (id, actor_id, category, action, entity_type, entity_id, entity_reference, description, old_values, new_values, ip_address, user_agent) VALUES (:id, :actor, 'PUBLIC_ENQUIRY', 'STATUS_UPDATED', 'TERMINAL_ENQUIRY', :entity, :reference, 'Public enquiry status updated.', :old_values, :new_values, :ip, :agent)");
        $audit->execute([
            ":id" => $logId,
            ":actor" => $userId,
            ":entity" => $id,
            ":reference" => $current["reference"],
            ":old_values" => json_encode(["status" => $current["status"]]),
            ":new_values" => json_encode(["status" => $status]),
            ":ip" => $_SERVER["REMOTE_ADDR"] ?? null,
            ":agent" => substr((string)($_SERVER["HTTP_USER_AGENT"] ?? ""), 0, 500)
        ]);
        $conn->commit();
        $reply(false, "Enquiry status updated.", ["status" => $status]);
    } catch (Throwable $e) {
        if ($conn->inTransaction()) $conn->rollBack();
        error_log("Enquiry status update failed: " . $e->getMessage());
        $reply(true, "Could not update enquiry status.", null, 500);
    }
}

header("Allow: GET, POST");
$reply(true, "Method not allowed.", null, 405);
