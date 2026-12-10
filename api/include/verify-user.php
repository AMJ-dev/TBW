<?php
    require_once __DIR__ . '/check-user.php';
    require_once __DIR__ . '/rate-limit/auth.php';
    if($my_details->account_status !== 'active') invalid_token();

    date_default_timezone_set("Africa/Lagos");
    try {
        $maintenanceQuery = $conn->query("SELECT maintenance_mode, emergency_maintenance, allow_staff_access, scheduled_start, scheduled_duration_minutes FROM maintenance_config ORDER BY created_at ASC LIMIT 1");
        $maintenance = $maintenanceQuery->fetch(PDO::FETCH_ASSOC);
        if ($maintenance && (bool) $maintenance["maintenance_mode"]) {
            $scheduledStart = !empty($maintenance["scheduled_start"]) ? strtotime((string) $maintenance["scheduled_start"]) : false;
            $now = time();
            $duration = max(1, (int) ($maintenance["scheduled_duration_minutes"] ?? 60));
            $active = (bool) $maintenance["emergency_maintenance"]
                || $scheduledStart === false
                || ($now >= $scheduledStart && $now < $scheduledStart + ($duration * 60));
            if ($active) {
                $requestPath = (string) (parse_url((string) ($_SERVER["REQUEST_URI"] ?? ""), PHP_URL_PATH) ?: "");
                $isMaintenanceConfig = preg_match('#/admin/config/maintenance(?:/|$)#i', $requestPath) === 1;
                $isSystemUser = ($my_details->account_type ?? "") === "system";
                $staffAccess = $isSystemUser && (bool) $maintenance["allow_staff_access"];
                $adminRecoveryAccess = $isMaintenanceConfig && $isSystemUser && (bool)($my_details->is_system_admin ?? false);
                if (!$staffAccess && !$adminRecoveryAccess) {
                    http_response_code(503);
                    header("Retry-After: 300");
                    echo json_encode([
                        "error" => true,
                        "data" => (string) ($maintenance["message"] ?? "The platform is temporarily unavailable for maintenance."),
                        "message" => "The platform is temporarily unavailable for maintenance.",
                        "code" => "MAINTENANCE_MODE"
                    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                    exit;
                }
            }
        }
    } catch (Throwable $maintenanceError) {
        error_log("Maintenance access check failed: " . $maintenanceError->getMessage());
    }
