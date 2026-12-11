<?php

/**
 * Resolve release authorisation and invoice clearance for a gate appointment.
 * Only reconciled payments reduce an invoice balance. When the lifecycle
 * configuration allows facility backed release, the organisation's open
 * invoice exposure must fit within its latest approved, non-delinquent limit.
 */
function gate_release_clearance(PDO $conn, string $appointmentId): array
{
    $containersQuery = $conn->prepare("
        SELECT ac.container_no, sc.id AS container_id, sc.shipment_id,
               sc.status AS container_status, sc.gate_out_at,
               s.organisation_id
        FROM gate_appointment_containers ac
        LEFT JOIN portal_shipment_containers sc
          ON UPPER(TRIM(sc.container_no)) = UPPER(TRIM(ac.container_no))
        LEFT JOIN portal_shipments s ON s.id = sc.shipment_id
        WHERE ac.appointment_id = :appointment_id
        ORDER BY ac.container_no
    ");
    $containersQuery->execute([":appointment_id" => $appointmentId]);
    $containers = $containersQuery->fetchAll(PDO::FETCH_ASSOC);

    $holds = [];
    $matchedContainers = array_values(array_filter($containers, static fn(array $row): bool => !empty($row["container_id"]) && !empty($row["shipment_id"])));
    if (!$containers) {
        $holds[] = "No containers are linked to this appointment";
    }
    if (count($matchedContainers) !== count($containers)) {
        $holds[] = "One or more appointment containers are not linked to a shipment";
    }

    $releaseAuthorised = count($matchedContainers) === count($containers) && count($containers) > 0;
    foreach ($matchedContainers as $container) {
        if (strtoupper((string) $container["container_status"]) !== "RELEASE_AUTHORISED" || !empty($container["gate_out_at"])) {
            $releaseAuthorised = false;
            $holds[] = "Container " . $container["container_no"] . " is not authorised for release";
        }
    }

    $holdQuery = $conn->prepare("
        SELECT DISTINCT h.hold_type, h.reason, c.container_no
        FROM gate_appointment_containers ac
        INNER JOIN portal_shipment_containers c
          ON UPPER(TRIM(c.container_no)) = UPPER(TRIM(ac.container_no))
        INNER JOIN portal_shipment_holds h
          ON h.shipment_id = c.shipment_id
         AND h.released_at IS NULL
         AND ((h.container_scoped = 0 AND h.container_id IS NULL) OR h.container_id = c.id)
        WHERE ac.appointment_id = :appointment_id
    ");
    $holdQuery->execute([":appointment_id" => $appointmentId]);
    foreach ($holdQuery->fetchAll(PDO::FETCH_ASSOC) as $activeHold) {
        $hold = "Active " . $activeHold["hold_type"] . " hold applies to " . $activeHold["container_no"];
        if (trim((string) ($activeHold["reason"] ?? "")) !== "") $hold .= ": " . trim((string) $activeHold["reason"]);
        $holds[] = $hold;
    }

    $settings = $conn->query("
        SELECT l.require_financial_clearance, l.allow_approved_credit_or_waiver
        FROM cargo_config_versions v
        INNER JOIN cargo_lifecycle_settings l ON l.config_version_id = v.id
        WHERE v.is_current = 1
        LIMIT 1
    ")->fetch(PDO::FETCH_ASSOC) ?: ["require_financial_clearance" => 1, "allow_approved_credit_or_waiver" => 0];

    $invoiceQuery = $conn->prepare("
        SELECT DISTINCT i.id, i.organisation_id, i.amount, i.currency, i.due_at,
               COALESCE(p.paid_amount, 0) AS paid_amount
        FROM finance_invoice_items ii
        INNER JOIN portal_shipment_containers sc
          ON sc.shipment_id = ii.shipment_id
         AND (ii.container_id IS NULL OR ii.container_id = sc.id)
        INNER JOIN gate_appointment_containers ac
          ON UPPER(TRIM(ac.container_no)) = UPPER(TRIM(sc.container_no))
         AND ac.appointment_id = :appointment_id
        INNER JOIN finance_invoices i ON i.id = ii.invoice_id AND i.status = 'ISSUED'
        LEFT JOIN (
            SELECT invoice_id, SUM(amount) AS paid_amount
            FROM finance_payments
            WHERE status = 'RECONCILED' AND invoice_id IS NOT NULL
            GROUP BY invoice_id
        ) p ON p.invoice_id = i.id
    ");
    $invoiceQuery->execute([":appointment_id" => $appointmentId]);
    $invoices = $invoiceQuery->fetchAll(PDO::FETCH_ASSOC);
    $outstanding = array_values(array_filter($invoices, static fn(array $invoice): bool => (float) $invoice["amount"] - (float) $invoice["paid_amount"] > 0.005));
    $invoiceBalance = array_sum(array_map(static fn(array $invoice): float => max(0, (float) $invoice["amount"] - (float) $invoice["paid_amount"]), $outstanding));

    $financialClear = !(bool) $settings["require_financial_clearance"] || $invoiceBalance <= 0.005;
    $creditEligible = false;
    if (!$financialClear && (bool) $settings["allow_approved_credit_or_waiver"] && $outstanding) {
        $organisationIds = array_values(array_unique(array_filter(array_column($matchedContainers, "organisation_id"))));
        $creditEligible = count($organisationIds) > 0 && count(array_filter(
            $outstanding,
            static fn(array $invoice): bool => strtoupper((string) $invoice["currency"]) !== "NGN"
        )) === 0;

        foreach ($organisationIds as $organisationId) {
            $exposureQuery = $conn->prepare("
                SELECT COALESCE(SUM(GREATEST(i.amount - COALESCE(p.paid_amount, 0), 0)), 0) AS exposure,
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
                WHERE i.organisation_id = :organisation_id
                  AND i.status = 'ISSUED'
                  AND i.currency = 'NGN'
            ");
            $exposureQuery->execute([":organisation_id" => $organisationId]);
            $exposure = $exposureQuery->fetch(PDO::FETCH_ASSOC) ?: ["exposure" => 0, "oldest_overdue" => null];

            $facilityQuery = $conn->prepare("
                SELECT requested_limit
                FROM credit_applications
                WHERE organisation_id = :organisation_id AND status = 'APPROVED'
                ORDER BY reviewed_at DESC, created_at DESC, id DESC
                LIMIT 1
            ");
            $facilityQuery->execute([":organisation_id" => $organisationId]);
            $facilityLimit = $facilityQuery->fetchColumn();

            $delinquencyQuery = $conn->prepare("
                SELECT 1
                FROM credit_applications a
                INNER JOIN finance_credit_tiers t ON t.id = a.credit_tier_id
                LEFT JOIN (
                    SELECT credit_application_id, SUM(amount) AS paid_amount
                    FROM finance_payments
                    WHERE status = 'RECONCILED' AND credit_application_id IS NOT NULL
                    GROUP BY credit_application_id
                ) p ON p.credit_application_id = a.id
                WHERE a.organisation_id = :organisation_id
                  AND a.status = 'APPROVED'
                  AND GREATEST(a.requested_limit - COALESCE(p.paid_amount, 0), 0) > 0
                  AND (
                      a.overdue_at IS NOT NULL
                      OR (
                          a.repayment_due_at IS NOT NULL
                          AND DATE_ADD(a.repayment_due_at, INTERVAL GREATEST(t.grace_period, 0) DAY) < CURRENT_DATE()
                      )
                  )
                LIMIT 1
            ");
            $delinquencyQuery->execute([":organisation_id" => $organisationId]);
            $hasOverdueCredit = (bool) $delinquencyQuery->fetchColumn();

            if ($facilityLimit === false || $hasOverdueCredit || $exposure["oldest_overdue"] !== null || (float) $exposure["exposure"] > (float) $facilityLimit) {
                $creditEligible = false;
                break;
            }
        }

        $financialClear = $creditEligible;
    }

    if (!$financialClear) {
        $holds[] = $invoiceBalance > 0.005
            ? "Unpaid invoice balance blocks gate-out"
            : "Financial clearance is required before gate-out";
        if ($creditEligible === false && (bool) $settings["allow_approved_credit_or_waiver"]) {
            $holds[] = "No eligible approved credit facility covers the organisation's outstanding invoices";
        }
    }

    return [
        "financial" => $financialClear,
        "release" => $releaseAuthorised,
        "invoice_balance" => $invoiceBalance,
        "outstanding_invoice_count" => count($outstanding),
        "credit_eligible" => $creditEligible,
        "holds" => array_values(array_unique($holds)),
        "containers" => $containers
    ];
}
