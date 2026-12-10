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

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    $reply(true, "Method not allowed.", null, 405);
}

if (($my_details->account_type ?? "") !== "system") {
    $reply(true, "Terminal reporting access is required.", null, 403);
}

$report = strtolower(trim((string) ($_POST["report"] ?? "")));
$limit = 1000;

try {
    if ($report === "operations") {
        $summaryQuery = $conn->query("
            SELECT COUNT(*) AS total,
                   COALESCE(SUM(DATE(movement_at) = CURRENT_DATE()), 0) AS today,
                   COALESCE(SUM(decision = 'ADMIT'), 0) AS admitted,
                   COALESCE(SUM(decision = 'REFER'), 0) AS referred,
                   COALESCE(SUM(decision = 'REJECT'), 0) AS rejected
            FROM gate_movement_records
        ");
        $summaryRow = $summaryQuery->fetch(PDO::FETCH_ASSOC);
        $rowsQuery = $conn->query("
            SELECT m.id, m.direction, m.decision, m.reason, m.override_reason,
                   m.movement_at, a.appointment_date,
                   v.plate AS vehicle_plate, d.name AS driver_name,
                   l.code AS gate_lane_code, l.name AS gate_lane_name
            FROM gate_movement_records m
            LEFT JOIN gate_appointments a ON a.id = m.appointment_id
            LEFT JOIN gate_vehicles v ON v.id = m.vehicle_id
            LEFT JOIN gate_drivers d ON d.id = m.driver_id
            LEFT JOIN gate_lanes l ON l.id = m.gate_lane_id
            ORDER BY m.movement_at DESC, m.id DESC
            LIMIT {$limit}
        ");
        $rows = $rowsQuery->fetchAll(PDO::FETCH_ASSOC);
        $summary = [
            ["label" => "Gate movements", "value" => (int) $summaryRow["total"], "detail" => "All recorded movements", "tone" => "info"],
            ["label" => "Today", "value" => (int) $summaryRow["today"], "detail" => "Movements on the current date", "tone" => "neutral"],
            ["label" => "Admitted", "value" => (int) $summaryRow["admitted"], "detail" => "ADMIT decisions", "tone" => "success"],
            ["label" => "Referred / rejected", "value" => (int) $summaryRow["referred"] + (int) $summaryRow["rejected"], "detail" => "REFER and REJECT decisions", "tone" => "warning"]
        ];
        $title = "Gate Movement Register";
        $description = "Recorded gate decisions and movement timestamps. This report does not estimate truck turnaround time.";
    } elseif ($report === "financial") {
        $invoiceTotals = $conn->query("
            SELECT COUNT(*) AS total,
                   COALESCE(SUM(i.amount), 0) AS invoiced,
                   COALESCE(SUM(COALESCE(p.paid_amount, 0)), 0) AS collected,
                   COALESCE(SUM(GREATEST(i.amount - COALESCE(p.paid_amount, 0), 0)), 0) AS outstanding
            FROM finance_invoices i
            LEFT JOIN (
                SELECT invoice_id, SUM(amount) AS paid_amount
                FROM finance_payments
                WHERE status = 'RECONCILED' AND invoice_id IS NOT NULL
                GROUP BY invoice_id
            ) p ON p.invoice_id = i.id
            WHERE i.status <> 'VOID'
        ")->fetch(PDO::FETCH_ASSOC);
        $rowsQuery = $conn->query("
            SELECT i.id, i.invoice_number, o.organisation_name AS customer,
                   i.category, i.description, i.amount, i.currency,
                   COALESCE(p.paid_amount, 0) AS collected,
                   GREATEST(i.amount - COALESCE(p.paid_amount, 0), 0) AS outstanding,
                   i.issued_at, i.due_at, i.status AS invoice_status
            FROM finance_invoices i
            INNER JOIN organisations o ON o.id = i.organisation_id
            LEFT JOIN (
                SELECT invoice_id, SUM(amount) AS paid_amount
                FROM finance_payments
                WHERE status = 'RECONCILED' AND invoice_id IS NOT NULL
                GROUP BY invoice_id
            ) p ON p.invoice_id = i.id
            ORDER BY i.issued_at DESC, i.created_at DESC
            LIMIT {$limit}
        ");
        $rows = $rowsQuery->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as &$row) {
            foreach (["amount", "collected", "outstanding"] as $field) $row[$field] = (float) $row[$field];
            $row["status"] = $row["invoice_status"] === "VOID"
                ? "Void"
                : ($row["outstanding"] <= 0 ? "Paid" : ($row["collected"] > 0 ? "Partially paid" : ($row["due_at"] < date("Y-m-d") ? "Overdue" : "Issued")));
            unset($row["invoice_status"]);
        }
        unset($row);
        $summary = [
            ["label" => "Invoices", "value" => (int) $invoiceTotals["total"], "detail" => "Non-void invoices", "tone" => "info"],
            ["label" => "Invoiced", "value" => (float) $invoiceTotals["invoiced"], "detail" => "Invoice ledger total", "format" => "currency", "tone" => "neutral"],
            ["label" => "Reconciled receipts", "value" => (float) $invoiceTotals["collected"], "detail" => "Receipts linked and reconciled", "format" => "currency", "tone" => "success"],
            ["label" => "Outstanding", "value" => (float) $invoiceTotals["outstanding"], "detail" => "Calculated from reconciled receipts", "format" => "currency", "tone" => "warning"]
        ];
        $title = "Invoice & Receivables Register";
        $description = "Issued invoices and reconciled receipts from the finance ledger. Storage accruals remain in the separate overstay register.";
    } elseif ($report === "compliance") {
        $summaryRow = $conn->query("
            SELECT COUNT(*) AS total,
                   COALESCE(SUM(status IN ('SCHEDULED','IN_PROGRESS','PENDING_REVIEW','FURTHER_EXAMINATION','CHANGES_REQUESTED')), 0) AS open_count,
                   COALESCE(SUM(status IN ('COMPLETED','APPROVED')), 0) AS completed,
                   COALESCE(SUM(status IN ('DISCREPANCY_FOUND','REJECTED','FURTHER_EXAMINATION')), 0) AS exceptions
            FROM terminal_examinations
        ")->fetch(PDO::FETCH_ASSOC);
        $rowsQuery = $conn->query("
            SELECT e.id, e.reference, e.examination_type, e.scheduled_date,
                   e.scheduled_time, e.completed_at, e.status, e.findings, e.remarks,
                   c.container_no, s.shipment_reference, s.bill_of_lading,
                   l.code AS location_code, l.name AS location_name,
                   u.full_name AS officer
            FROM terminal_examinations e
            LEFT JOIN portal_shipment_containers c ON c.id = e.container_id
            LEFT JOIN portal_shipments s ON s.id = e.shipment_id
            LEFT JOIN terminal_locations l ON l.id = e.location_id
            LEFT JOIN users u ON u.id = e.officer_id
            ORDER BY e.scheduled_date DESC, e.scheduled_time DESC, e.id DESC
            LIMIT {$limit}
        ");
        $rows = $rowsQuery->fetchAll(PDO::FETCH_ASSOC);
        $summary = [
            ["label" => "Examinations", "value" => (int) $summaryRow["total"], "detail" => "All scheduled examination records", "tone" => "info"],
            ["label" => "Open", "value" => (int) $summaryRow["open_count"], "detail" => "Awaiting completion or review", "tone" => "warning"],
            ["label" => "Completed", "value" => (int) $summaryRow["completed"], "detail" => "Completed or approved", "tone" => "success"],
            ["label" => "Exceptions", "value" => (int) $summaryRow["exceptions"], "detail" => "Discrepancy, rejection, or further examination", "tone" => "critical"]
        ];
        $title = "Terminal Examination Register";
        $description = "Terminal examination schedules, responsible officers, recorded findings, and review status. Authority outcomes remain with the competent authority.";
    } else {
        $reply(true, "Choose operations, financial, or compliance reporting.", null, 422);
    }

    $reply(false, "Live report data loaded.", [
        "report" => $report,
        "title" => $title,
        "description" => $description,
        "generated_at" => date(DATE_ATOM),
        "row_limit" => $limit,
        "rows" => $rows,
        "summary" => $summary
    ]);
} catch (Throwable $e) {
    error_log("Live report load failed ({$report}): " . $e->getMessage());
    $reply(true, "Could not load this live report.", null, 500);
}
