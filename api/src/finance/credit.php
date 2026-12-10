<?php

require_once __DIR__ . "/common.php";
finance_require_system_user();

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "GET") {
    header("Allow: GET");
    finance_reply(true, "Method not allowed.", null, 405);
}

try {
    $stmt = $conn->query("
        SELECT o.id, o.organisation_name AS customer, o.verification_status,
               app.status AS application_status, app.requested_limit,
               app.created_at AS application_date,
               app.reviewed_at AS last_reviewed, app.notes, app.review_notes,
               tier.name AS tier_name, tier.payment_duration, tier.payment_unit,
               approved_app.requested_limit AS approved_limit,
               approved_tier.name AS approved_tier_name,
               approved_tier.payment_duration AS approved_payment_duration,
               approved_tier.payment_unit AS approved_payment_unit,
               COALESCE(exposure.outstanding, 0) AS exposure,
               exposure.oldest_overdue
        FROM organisations o
        LEFT JOIN credit_applications app ON app.id = (
            SELECT latest.id FROM credit_applications latest
            WHERE latest.organisation_id = o.id
            ORDER BY latest.created_at DESC, latest.id DESC LIMIT 1
        )
        LEFT JOIN finance_credit_tiers tier ON tier.id = app.credit_tier_id
        LEFT JOIN credit_applications approved_app ON approved_app.id = (
            SELECT approved.id FROM credit_applications approved
            WHERE approved.organisation_id = o.id AND approved.status = 'APPROVED'
            ORDER BY approved.reviewed_at DESC, approved.created_at DESC, approved.id DESC LIMIT 1
        )
        LEFT JOIN finance_credit_tiers approved_tier ON approved_tier.id = approved_app.credit_tier_id
        LEFT JOIN (
            SELECT i.organisation_id,
                   SUM(GREATEST(i.amount - COALESCE(p.paid_amount, 0), 0)) AS outstanding,
                   MIN(CASE WHEN i.due_at < CURRENT_DATE()
                              AND GREATEST(i.amount - COALESCE(p.paid_amount, 0), 0) > 0
                            THEN i.due_at ELSE NULL END) AS oldest_overdue
            FROM finance_invoices i
            LEFT JOIN (
                SELECT invoice_id, SUM(amount) AS paid_amount
                FROM finance_payments
                WHERE status = 'RECONCILED' AND invoice_id IS NOT NULL
                GROUP BY invoice_id
            ) p ON p.invoice_id = i.id
            WHERE i.status = 'ISSUED' AND i.currency = 'NGN'
            GROUP BY i.organisation_id
        ) exposure ON exposure.organisation_id = o.id
        WHERE o.verification_status = 'verified'
          AND o.organisation_type IN ('importer', 'agent')
        ORDER BY o.organisation_name
    ");
    $customers = $stmt->fetchAll(PDO::FETCH_ASSOC);
    foreach ($customers as &$customer) {
        $limit = (float) ($customer["approved_limit"] ?? 0);
        $exposure = (float) $customer["exposure"];
        $customer["limit"] = $limit;
        $customer["exposure"] = $exposure;
        $customer["available"] = max(0, $limit - $exposure);
        $customer["utilisation"] = $limit > 0 ? round($exposure / $limit * 100, 1) : 0;
        $customer["tier"] = $customer["approved_tier_name"] ?: ($customer["tier_name"] ?: "No facility");
        $paymentDuration = $customer["approved_payment_duration"] ?: $customer["payment_duration"];
        $paymentUnit = $customer["approved_payment_unit"] ?: $customer["payment_unit"];
        $customer["payment_terms"] = $paymentDuration
            ? $paymentDuration . " " . strtolower((string) $paymentUnit)
            : "—";
        $customer["status"] = in_array($customer["application_status"], ["PENDING_REVIEW", "UNDER_REVIEW", "CHANGES_REQUESTED"], true)
            ? "Application pending"
            : ($limit <= 0 ? "Inactive" : ($exposure >= $limit ? "At limit" : ($customer["utilisation"] >= 85 ? "Approaching limit" : "Healthy")));
        $customer["notes"] = $customer["review_notes"] ?: ($customer["notes"] ?: "");
    }
    unset($customer);
    finance_reply(false, "Credit exposure loaded.", ["customers" => $customers]);
} catch (Throwable $e) {
    error_log("Finance credit exposure load failed: " . $e->getMessage());
    finance_reply(true, "Could not load credit exposure.", null, 500);
}
