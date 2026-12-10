<?php
require_once dirname(__DIR__, 2) . '/include/set-header.php';

try {
    date_default_timezone_set("Africa/Lagos");
    $q = $conn->query("
        SELECT maintenance_mode, emergency_maintenance, allow_staff_access, message,
               scheduled_start, scheduled_duration_minutes
        FROM maintenance_config
        ORDER BY created_at ASC
        LIMIT 1
    ");
    $config = $q->fetch(PDO::FETCH_ASSOC) ?: [
        "maintenance_mode" => 0,
        "emergency_maintenance" => 0,
        "allow_staff_access" => 1,
        "message" => "TRÏNŪ's platform is temporarily unavailable for maintenance. We apologise for the inconvenience and will restore service as soon as possible.",
        "scheduled_start" => null,
        "scheduled_duration_minutes" => 60
    ];

    $startTime = !empty($config["scheduled_start"]) ? strtotime((string) $config["scheduled_start"]) : false;
    $duration = max(1, (int) ($config["scheduled_duration_minutes"] ?? 60));
    $nowTimestamp = time();
    $scheduledWindowActive = $startTime !== false && $nowTimestamp >= $startTime && $nowTimestamp < $startTime + ($duration * 60);
    $maintenanceActive = (bool) $config["maintenance_mode"] && (
        (bool) $config["emergency_maintenance"]
        || $startTime === false
        || $scheduledWindowActive
    );
    $now = date("Y-m-d H:i:s");

    $q = $conn->prepare("
        SELECT
            id,
            message,
            severity,
            active,
            audience,
            starts_at,
            ends_at
        FROM maintenance_notices
        WHERE active = 1
          AND audience IN ('public', 'portal', 'all')
          AND (starts_at IS NULL OR starts_at <= :starts_now)
          AND (ends_at IS NULL OR ends_at > :ends_now)
        ORDER BY
            CASE severity
                WHEN 'critical' THEN 1
                WHEN 'warning' THEN 2
                ELSE 3
            END,
            created_at DESC
        LIMIT 1
    ");

    $q->execute([
        "starts_now" => $now,
        "ends_now" => $now
    ]);

    $notice = $q->fetch(PDO::FETCH_ASSOC);

    echo json_encode([
        "error" => false,
        "data" => "Maintenance schedule loaded successfully",
        "code" => [
            "message" => $maintenanceActive ? $config["message"] : ($notice["message"] ?? $config["message"]),
            "severity" => $notice["severity"] ?? "info",
            "scheduled_start" => $config["scheduled_start"],
            "duration_minutes" => $duration,
            "maintenance_active" => $maintenanceActive,
            "allow_staff_access" => (bool) $config["allow_staff_access"],
            "emergency_maintenance" => (bool) $config["emergency_maintenance"]
        ]
    ]);
} catch (Throwable $e) {
    error_log($e->getMessage());
    

    echo json_encode([
        "error" => true,
        "data" => "Unable to load the maintenance schedule",
        "code" => null
    ]);
}
