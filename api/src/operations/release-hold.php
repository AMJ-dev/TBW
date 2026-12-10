<?php

require_once dirname(__DIR__, 2) . "/include/verify-user.php";

header("Content-Type: application/json; charset=utf-8");

$reply = static function (int $status, bool $error, string $message, $code = null): void {
    http_response_code($status);
    echo json_encode(["status" => $status, "error" => $error, "success" => !$error, "message" => $message, "data" => $error ? $message : true, "code" => $code], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};

try {
    if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
        header("Allow: POST");
        $reply(405, true, "Method not allowed.");
    }

    if (($my_details->account_type ?? "") !== "system") {
        $reply(403, true, "Terminal operations access is required.");
    }

    $holdId = trim((string) ($_POST["id"] ?? ""));
    $releaseReason = trim((string) ($_POST["release_reason"] ?? ""));
    if (!preg_match('/^[a-f0-9-]{36}$/i', $holdId)) $reply(422, true, "Select a valid hold record.");

    $conn->beginTransaction();
    $holdQuery = $conn->prepare("
        SELECT h.*, s.shipment_reference, c.container_no
        FROM portal_shipment_holds h
        INNER JOIN portal_shipments s ON s.id = h.shipment_id
        LEFT JOIN portal_shipment_containers c ON c.id = h.container_id
        WHERE h.id = :id
        LIMIT 1
        FOR UPDATE
    ");
    $holdQuery->execute([":id" => $holdId]);
    $hold = $holdQuery->fetch(PDO::FETCH_ASSOC);
    if (!$hold) {
        $conn->rollBack();
        $reply(404, true, "Hold record not found.");
    }
    if ($hold["released_at"] !== null) {
        $conn->rollBack();
        $reply(409, true, "This hold has already been released.");
    }
    if ((bool) $hold["release_reason_required"] && strlen($releaseReason) < 5) {
        $conn->rollBack();
        $reply(422, true, "Enter a release reason of at least 5 characters.");
    }
    if (strlen($releaseReason) > 1000) {
        $conn->rollBack();
        $reply(422, true, "The release reason cannot exceed 1000 characters.");
    }

    $update = $conn->prepare("UPDATE portal_shipment_holds SET released_by = :released_by, released_at = CURRENT_TIMESTAMP, release_reason = :release_reason WHERE id = :id AND released_at IS NULL");
    $update->execute([
        ":released_by" => (string) $my_details->id,
        ":release_reason" => $releaseReason === "" ? null : $releaseReason,
        ":id" => $holdId
    ]);
    if ($update->rowCount() !== 1) {
        $conn->rollBack();
        $reply(409, true, "This hold was changed by another operator. Refresh and try again.");
    }

    $audit = $conn->prepare("
        INSERT INTO activity_logs (
            id, actor_id, category, action, entity_type, entity_id, entity_reference,
            description, reason, old_values, new_values, metadata, severity, created_at
        ) VALUES (
            :id, :actor_id, 'SHIPMENT', 'SHIPMENT_HOLD_RELEASED', 'SHIPMENT_HOLD', :entity_id, :reference,
            'Operational cargo hold released.', :reason, :old_values, :new_values, :metadata, 'INFO', CURRENT_TIMESTAMP
        )
    ");
    $audit->execute([
        ":id" => generateId(),
        ":actor_id" => (string) $my_details->id,
        ":entity_id" => $holdId,
        ":reference" => (string) ($hold["shipment_reference"] ?? $hold["container_no"] ?? ""),
        ":reason" => $releaseReason === "" ? null : $releaseReason,
        ":old_values" => json_encode(["released_at" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ":new_values" => json_encode(["released_at" => date("Y-m-d H:i:s"), "release_reason" => $releaseReason], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ":metadata" => json_encode(["shipment_id" => $hold["shipment_id"], "container_id" => $hold["container_id"], "hold_type" => $hold["hold_type"]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
    ]);

    $conn->commit();
    $reply(200, false, "Cargo hold released.", ["id" => $holdId]);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log("Operations hold release failed: " . $e->getMessage());
    $reply(500, true, "Could not release this cargo hold.");
}
