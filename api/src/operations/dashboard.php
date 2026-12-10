<?php

require_once dirname(__DIR__, 2) . "/include/verify-user.php";

$reply = static function (bool $error, string $message, $code = null, int $status = 200): void {
    http_response_code($status);
    echo json_encode(["status" => $status, "error" => $error, "success" => !$error, "message" => $message, "data" => $error ? $message : true, "code" => $code], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "GET") {
    header("Allow: GET");
    $reply(true, "Method not allowed.", null, 405);
}

if (($my_details->account_type ?? "") !== "system") {
    $reply(true, "Terminal operations access is required.", null, 403);
}

try {
    $activeCargo = (int)$conn->query("SELECT COUNT(*) FROM portal_shipment_containers c INNER JOIN portal_shipments s ON s.id = c.shipment_id WHERE c.received_at IS NOT NULL AND c.gate_out_at IS NULL AND c.status NOT IN ('GATE_OUT','TRANSFERRED_OUT','RETURNED_RE_EXPORTED','CANCELLED') AND s.status NOT IN ('CANCELLED','REJECTED')")->fetchColumn();
    $yardContainers = (int)$conn->query("SELECT COUNT(*) FROM portal_shipment_containers c INNER JOIN terminal_locations l ON l.id = c.current_location_id WHERE c.received_at IS NOT NULL AND c.gate_out_at IS NULL AND l.kind = 'YARD' AND l.status = 'active'")->fetchColumn();
    $warehouseContainers = (int)$conn->query("SELECT COUNT(*) FROM portal_shipment_containers c INNER JOIN terminal_locations l ON l.id = c.current_location_id WHERE c.received_at IS NOT NULL AND c.gate_out_at IS NULL AND l.kind = 'WAREHOUSE' AND l.status = 'active'")->fetchColumn();
    $activeHolds = (int)$conn->query("
        SELECT COUNT(DISTINCT c.id)
        FROM portal_shipment_containers c
        INNER JOIN portal_shipment_holds h
            ON h.shipment_id = c.shipment_id
            AND h.released_at IS NULL
            AND ((h.container_scoped = 0 AND h.container_id IS NULL) OR h.container_id = c.id)
        WHERE c.gate_out_at IS NULL
          AND c.status NOT IN ('GATE_OUT','TRANSFERRED_OUT','RETURNED_RE_EXPORTED','CANCELLED')
    ")->fetchColumn();
    $todayAppointments = (int)$conn->query("SELECT COUNT(*) FROM gate_appointments WHERE appointment_date = CURRENT_DATE() AND status IN ('Confirmed','Arrived','In Terminal')")->fetchColumn();
    $openExaminations = (int)$conn->query("SELECT COUNT(*) FROM terminal_examinations WHERE status IN ('SCHEDULED','IN_PROGRESS','PENDING_REVIEW','FURTHER_EXAMINATION','CHANGES_REQUESTED')")->fetchColumn();

    $locationsStmt = $conn->query("SELECT l.id, l.code, l.name, l.kind, l.capacity, l.capacity_unit, COALESCE(SUM(CASE WHEN c.size LIKE '%40%' OR c.size LIKE '%45%' THEN 2 ELSE 1 END),0) AS occupied_units FROM terminal_locations l LEFT JOIN portal_shipment_containers c ON c.current_location_id = l.id AND c.received_at IS NOT NULL AND c.gate_out_at IS NULL AND c.status NOT IN ('TRANSFERRED_OUT','RETURNED_RE_EXPORTED','CANCELLED') WHERE l.status = 'active' GROUP BY l.id, l.code, l.name, l.kind, l.capacity, l.capacity_unit ORDER BY l.kind, l.code");
    $locations = $locationsStmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($locations as &$location) {
        $location["capacity"] = $location["capacity"] !== null ? (float)$location["capacity"] : null;
        $location["occupied_units"] = (float)$location["occupied_units"];
        $location["available_units"] = $location["capacity"] !== null ? max(0, $location["capacity"] - $location["occupied_units"]) : null;
    }
    unset($location);

    $eventsStmt = $conn->query("SELECT a.id, a.category, a.action, a.entity_type, a.entity_reference, a.description, a.created_at, u.full_name AS actor FROM activity_logs a LEFT JOIN users u ON u.id = a.actor_id WHERE a.category IN ('GATE','INVENTORY','RECEIVING','EXAMINATION','SHIPMENT','MANIFEST','YARD','WAREHOUSE') ORDER BY a.created_at DESC LIMIT 12");
    $reply(false, "Live terminal operations summary loaded.", [
        "generated_at" => date(DATE_ATOM),
        "metrics" => [
            "cargo_in_terminal" => $activeCargo,
            "yard_containers" => $yardContainers,
            "warehouse_containers" => $warehouseContainers,
            "active_holds" => $activeHolds,
            "today_gate_appointments" => $todayAppointments,
            "open_examinations" => $openExaminations
        ],
        "locations" => $locations,
        "recent_events" => $eventsStmt->fetchAll(PDO::FETCH_ASSOC)
    ]);
} catch (Throwable $e) {
    error_log("Operations dashboard query failed: " . $e->getMessage());
    $reply(true, "Could not load the live operations summary.", null, 500);
}
