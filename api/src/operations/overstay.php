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

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "GET") {
    header("Allow: GET");
    $reply(true, "Method not allowed.", null, 405);
}

if (($my_details->account_type ?? "") !== "system") {
    $reply(true, "Terminal operations access is required.", null, 403);
}

try {
    $currentConfigQuery = $conn->query("
        SELECT id, effective_from
        FROM storage_config_versions
        WHERE effective_from <= CURDATE()
        ORDER BY effective_from DESC, id DESC
        LIMIT 1
    ");
    $currentConfig = $currentConfigQuery->fetch(PDO::FETCH_ASSOC) ?: null;

    $stmt = $conn->query("
        SELECT
            c.id,
            c.shipment_id,
            s.shipment_reference,
            s.bill_of_lading,
            c.container_no,
            c.size AS container_size,
            s.consignee,
            o.organisation_name AS organisation,
            s.cargo_description AS cargo,
            COALESCE(NULLIF(CONCAT_WS(' / ', NULLIF(l.name, ''), NULLIF(l.code, '')), ''), 'Unassigned') AS storage_location,
            DATE(c.stored_at) AS storage_date,
            GREATEST(DATEDIFF(CURDATE(), DATE(c.stored_at)) + 1, 0) AS days_in_storage,
            COALESCE(accrual.free_days, current_config.free_days, 0) AS free_days,
            COALESCE(accrual.chargeable_days, 0) AS chargeable_days,
            COALESCE(accrual.accrued_amount, 0) AS accrued_amount,
            COALESCE(accrual.amount_paid, 0) AS amount_paid,
            COALESCE(accrual.amount_outstanding, 0) AS amount_outstanding,
            COALESCE(accrual.currency_code, current_config.currency_code, 'NGN') AS currency_code,
            COALESCE(accrual.is_overstay, 0) AS is_overstay,
            COALESCE(accrual.is_escalated, 0) AS is_escalated,
            COALESCE(accrual.waived_days, 0) AS waived_days,
            COALESCE(accrual.charge_days, 0) AS charge_days,
            accrual.last_charge_date,
            current_config.id AS storage_config_id,
            current_config.effective_from AS storage_config_effective_from,
            c.updated_at
        FROM portal_shipment_containers c
        INNER JOIN portal_shipments s ON s.id = c.shipment_id
        LEFT JOIN organisations o ON o.id = s.organisation_id
        LEFT JOIN terminal_locations l ON l.id = c.current_location_id
        LEFT JOIN (
            SELECT
                container_id,
                MAX(free_days) AS free_days,
                SUM(CASE WHEN storage_day > free_days THEN 1 ELSE 0 END) AS chargeable_days,
                SUM(daily_amount) AS accrued_amount,
                SUM(amount_paid) AS amount_paid,
                SUM(amount_outstanding) AS amount_outstanding,
                MAX(currency_code) AS currency_code,
                MAX(is_overstay) AS is_overstay,
                MAX(is_overstay_escalated) AS is_escalated,
                SUM(CASE WHEN payment_status = 'WAIVED' THEN 1 ELSE 0 END) AS waived_days,
                COUNT(*) AS charge_days,
                MAX(charge_date) AS last_charge_date
            FROM storage_container_daily_charges
            GROUP BY container_id
        ) accrual ON accrual.container_id = c.id
        LEFT JOIN storage_config_versions current_config
            ON current_config.id = (
                SELECT config.id
                FROM storage_config_versions config
                WHERE config.effective_from <= CURDATE()
                ORDER BY config.effective_from DESC, config.id DESC
                LIMIT 1
            )
        WHERE c.stored_at IS NOT NULL
          AND c.gate_out_at IS NULL
          AND c.status NOT IN ('GATE_OUT', 'TRANSFERRED_OUT', 'RETURNED_RE_EXPORTED', 'CANCELLED')
          AND s.status NOT IN ('CANCELLED', 'REJECTED')
        ORDER BY c.stored_at ASC, c.container_no ASC
    ");

    $records = $stmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($records as &$record) {
        foreach (["days_in_storage", "free_days", "chargeable_days", "waived_days", "charge_days"] as $field) {
            $record[$field] = (int) $record[$field];
        }
        foreach (["accrued_amount", "amount_paid", "amount_outstanding"] as $field) {
            $record[$field] = (float) $record[$field];
        }
        $record["is_overstay"] = (bool) $record["is_overstay"];
        $record["is_escalated"] = (bool) $record["is_escalated"];
        $record["tariff_configured"] = $record["storage_config_id"] !== null || $record["charge_days"] > 0;

        if ($record["charge_days"] > 0 && $record["amount_outstanding"] > 0) {
            $record["status"] = "Charges pending";
        } elseif ($record["charge_days"] > 0 && $record["waived_days"] >= $record["charge_days"]) {
            $record["status"] = "Charges waived";
        } elseif ($record["charge_days"] > 0) {
            $record["status"] = "Charges settled";
        } elseif (!$record["tariff_configured"]) {
            $record["status"] = "Tariff required";
        } elseif ($record["days_in_storage"] > $record["free_days"]) {
            $record["status"] = "Awaiting accrual";
        } else {
            $record["status"] = "Within free period";
        }

        unset($record["storage_config_id"]);
    }
    unset($record);

    $summary = [
        "containers_in_storage" => count($records),
        "overstay_flagged" => count(array_filter($records, static fn(array $record): bool => $record["is_overstay"])),
        "escalated" => count(array_filter($records, static fn(array $record): bool => $record["is_escalated"])),
        "accrued_amount" => array_sum(array_column($records, "accrued_amount")),
        "amount_outstanding" => array_sum(array_column($records, "amount_outstanding"))
    ];

    $reply(false, "Storage accrual records loaded.", [
        "generated_at" => date(DATE_ATOM),
        "summary" => $summary,
        "storage_configuration" => [
            "configured" => $currentConfig !== null,
            "effective_from" => $currentConfig["effective_from"] ?? null
        ],
        "records" => $records
    ]);
} catch (Throwable $e) {
    error_log("Operations overstay ledger failed: " . $e->getMessage());
    $reply(true, "Could not load storage accrual records.", null, 500);
}
