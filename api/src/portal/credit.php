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

$applicationId = trim((string) ($_GET["application_id"] ?? ""));

try {
    if ($applicationId !== "") {
        $applicationQuery = $conn->prepare("
            SELECT a.id, a.credit_tier_id, t.name AS tier_name,
                   t.payment_duration, t.payment_unit, a.requested_limit,
                   a.status, a.created_at, a.reviewed_at, a.review_notes,
                   (SELECT COALESCE(SUM(p.amount), 0) FROM finance_payments p WHERE p.credit_application_id = a.id AND p.status = 'RECONCILED') AS paid_amount,
                   (SELECT COALESCE(SUM(p.amount), 0) FROM finance_payments p WHERE p.credit_application_id = a.id AND p.status = 'PENDING') AS pending_amount
            FROM credit_applications a
            LEFT JOIN finance_credit_tiers t ON t.id = a.credit_tier_id
            WHERE a.id = :application_id AND a.organisation_id = :organisation_id
            LIMIT 1
        ");
        $applicationQuery->execute([":application_id" => $applicationId, ":organisation_id" => $organisationId]);
        $application = $applicationQuery->fetch(PDO::FETCH_ASSOC);
        if (!$application) $reply(true, "This credit application was not found for your organisation.", null, 404);
        $application["requested_limit"] = (float) $application["requested_limit"];
        $application["paid_amount"] = (float) $application["paid_amount"];
        $application["pending_amount"] = (float) $application["pending_amount"];
        $application["payment_terms"] = $application["payment_duration"]
            ? $application["payment_duration"] . " " . strtolower((string) $application["payment_unit"])
            : null;
        $application["balance_due"] = $application["status"] === "APPROVED"
            ? max(0.0, $application["requested_limit"] - $application["paid_amount"])
            : 0.0;
        $application["available_to_pay"] = $application["status"] === "APPROVED"
            ? max(0.0, $application["requested_limit"] - $application["paid_amount"] - $application["pending_amount"])
            : 0.0;
        unset($application["payment_duration"], $application["payment_unit"]);
        $reply(false, "Credit application loaded for payment.", ["application" => $application]);
    }

    $applicationQuery = $conn->prepare("
        SELECT a.id, a.credit_tier_id, t.name AS tier_name,
               t.payment_duration, t.payment_unit, a.requested_limit,
               a.status, a.created_at, a.reviewed_at, a.review_notes,
               (SELECT COALESCE(SUM(p.amount), 0) FROM finance_payments p WHERE p.credit_application_id = a.id AND p.status = 'RECONCILED') AS paid_amount,
               (SELECT COALESCE(SUM(p.amount), 0) FROM finance_payments p WHERE p.credit_application_id = a.id AND p.status = 'PENDING') AS pending_amount
        FROM credit_applications a
        LEFT JOIN finance_credit_tiers t ON t.id = a.credit_tier_id
        WHERE a.organisation_id = :organisation_id
        ORDER BY a.created_at DESC, a.id DESC
    ");
    $applicationQuery->execute([":organisation_id" => $organisationId]);
    $applications = $applicationQuery->fetchAll(PDO::FETCH_ASSOC);
    foreach ($applications as &$application) {
        $application["requested_limit"] = (float) $application["requested_limit"];
        $application["paid_amount"] = (float) $application["paid_amount"];
        $application["pending_amount"] = (float) $application["pending_amount"];
        $application["balance_due"] = $application["status"] === "APPROVED"
            ? max(0.0, $application["requested_limit"] - $application["paid_amount"])
            : 0.0;
        $application["available_to_pay"] = $application["status"] === "APPROVED"
            ? max(0.0, $application["requested_limit"] - $application["paid_amount"] - $application["pending_amount"])
            : 0.0;
        $application["payment_terms"] = $application["payment_duration"]
            ? $application["payment_duration"] . " " . strtolower((string) $application["payment_unit"])
            : null;
        unset($application["payment_duration"], $application["payment_unit"]);
    }
    unset($application);

    $reply(false, "Organisation credit applications loaded.", ["applications" => $applications]);
} catch (Throwable $e) {
    error_log("Portal credit profile load failed: " . $e->getMessage());
    $reply(true, "Could not load the organisation credit profile.", null, 500);
}
