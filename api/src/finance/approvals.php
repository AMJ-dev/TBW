<?php

require_once __DIR__ . "/common.php";
finance_require_system_user();

$method = strtoupper((string) ($_SERVER["REQUEST_METHOD"] ?? "GET"));
if ($method === "GET") {
    try {
        $stmt = $conn->query("
            SELECT a.id, a.organisation_id, o.organisation_name AS customer,
                   a.credit_tier_id, t.name AS tier, a.requested_limit,
                   a.average_monthly_spend, a.bank_name,
                   a.bank_contact, a.trade_reference_1, a.trade_reference_2,
                   a.notes, a.status, a.reviewed_by, a.reviewed_at,
                   a.review_notes, a.created_at
            FROM credit_applications a
            INNER JOIN organisations o ON o.id = a.organisation_id
            LEFT JOIN finance_credit_tiers t ON t.id = a.credit_tier_id
            ORDER BY CASE WHEN a.status IN ('PENDING_REVIEW', 'UNDER_REVIEW', 'CHANGES_REQUESTED') THEN 0 ELSE 1 END,
                     a.created_at DESC
            LIMIT 1000
        ");
        $applications = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($applications as &$application) {
            $application["requested_limit"] = (float) $application["requested_limit"];
            $application["average_monthly_spend"] = $application["average_monthly_spend"] !== null ? (float) $application["average_monthly_spend"] : null;
        }
        unset($application);
        finance_reply(false, "Credit applications loaded.", ["applications" => $applications]);
    } catch (Throwable $e) {
        error_log("Finance credit applications load failed: " . $e->getMessage());
        finance_reply(true, "Could not load credit applications.", null, 500);
    }
}

if ($method !== "POST") {
    header("Allow: GET, POST");
    finance_reply(true, "Method not allowed.", null, 405);
}

$applicationId = trim((string) ($_POST["application_id"] ?? ""));
$decision = strtoupper(trim((string) ($_POST["decision"] ?? "")));
$reviewNotes = trim((string) ($_POST["review_notes"] ?? ""));
if ($applicationId === "" || !in_array($decision, ["APPROVED", "REJECTED", "CHANGES_REQUESTED"], true) || $reviewNotes === "" || mb_strlen($reviewNotes) > 2000) {
    finance_reply(true, "Choose a decision and enter review notes up to 2,000 characters.", null, 422);
}

try {
    $conn->beginTransaction();
    $query = $conn->prepare("SELECT organisation_id, requested_limit, status FROM credit_applications WHERE id = :id LIMIT 1 FOR UPDATE");
    $query->execute([":id" => $applicationId]);
    $application = $query->fetch(PDO::FETCH_ASSOC);
    if (!$application) finance_abort("This credit application could not be found.", 404);
    if (!in_array($application["status"], ["PENDING_REVIEW", "UNDER_REVIEW", "CHANGES_REQUESTED"], true)) {
        finance_abort("This credit application has already been decided.", 409);
    }

    $update = $conn->prepare("UPDATE credit_applications SET status = :status, reviewed_by = :reviewed_by, reviewed_at = CURRENT_TIMESTAMP, review_notes = :review_notes WHERE id = :id");
    $update->execute([
        ":status" => $decision,
        ":reviewed_by" => (string) $my_details->id,
        ":review_notes" => $reviewNotes,
        ":id" => $applicationId
    ]);
    finance_audit($conn, (string) $my_details->id, "CREDIT_APPLICATION_" . $decision, "CREDIT_APPLICATION", $applicationId, $applicationId, ["status" => $application["status"]], ["status" => $decision, "approved_limit" => $decision === "APPROVED" ? $application["requested_limit"] : null, "review_notes" => $reviewNotes]);
    $conn->commit();
    finance_reply(false, "Credit application decision saved.", ["application_id" => $applicationId, "status" => $decision]);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log("Finance credit application decision failed: " . $e->getMessage());
    finance_reply(true, "Could not save this credit application decision.", null, 500);
}
