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

if (($_SERVER["REQUEST_METHOD"] ?? "GET") !== "GET") {
    header("Allow: GET");
    $reply(true, "Method not allowed.", null, 405);
}

$organisationId = trim((string) ($my_details->organisation_id ?? ""));
if (($my_details->account_type ?? "") !== "organisation" || $organisationId === "") {
    $reply(true, "An organisation account is required to view this credit profile.", null, 403);
}

try {
    $applicationQuery = $conn->prepare("
        SELECT a.id, a.credit_tier_id, t.name AS tier_name,
               t.payment_duration, t.payment_unit, a.requested_limit,
               a.status, a.created_at, a.reviewed_at, a.review_notes
        FROM credit_applications a
        LEFT JOIN finance_credit_tiers t ON t.id = a.credit_tier_id
        WHERE a.organisation_id = :organisation_id
        ORDER BY a.created_at DESC, a.id DESC
    ");
    $applicationQuery->execute([":organisation_id" => $organisationId]);
    $applications = $applicationQuery->fetchAll(PDO::FETCH_ASSOC);
    foreach ($applications as &$application) {
        $application["requested_limit"] = (float) $application["requested_limit"];
        $application["payment_terms"] = $application["payment_duration"]
            ? $application["payment_duration"] . " " . strtolower((string) $application["payment_unit"])
            : null;
        unset($application["payment_duration"], $application["payment_unit"]);
    }
    unset($application);

    $latest = $applications[0] ?? null;
    $facilityLimit = $latest && $latest["status"] === "APPROVED"
        ? (float) $latest["requested_limit"]
        : 0.0;

    $exposureQuery = $conn->prepare("
        SELECT COALESCE(SUM(GREATEST(i.amount - COALESCE(p.paid_amount, 0), 0)), 0) AS outstanding
        FROM finance_invoices i
        LEFT JOIN (
            SELECT invoice_id, SUM(amount) AS paid_amount
            FROM finance_payments
            WHERE status = 'RECONCILED' AND invoice_id IS NOT NULL
            GROUP BY invoice_id
        ) p ON p.invoice_id = i.id
        WHERE i.organisation_id = :organisation_id AND i.status = 'ISSUED'
    ");
    $exposureQuery->execute([":organisation_id" => $organisationId]);
    $exposure = (float) $exposureQuery->fetchColumn();

    $reply(false, "Organisation credit profile loaded.", [
        "facility" => [
            "status" => $latest["status"] ?? "NO_APPLICATION",
            "tier" => $latest["tier_name"] ?? null,
            "limit" => $facilityLimit,
            "exposure" => $exposure,
            "available" => max(0.0, $facilityLimit - $exposure),
            "utilisation" => $facilityLimit > 0 ? round($exposure / $facilityLimit * 100, 1) : 0.0,
            "payment_terms" => $latest["payment_terms"] ?? null,
            "reviewed_at" => $latest["reviewed_at"] ?? null
        ],
        "applications" => $applications
    ]);
} catch (Throwable $e) {
    error_log("Portal credit profile load failed: " . $e->getMessage());
    $reply(true, "Could not load the organisation credit profile.", null, 500);
}
