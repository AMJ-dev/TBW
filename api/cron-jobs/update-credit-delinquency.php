<?php

date_default_timezone_set("Africa/Lagos");
if (PHP_SAPI !== "cli") {
    exit;
}

chdir(dirname(__DIR__, 2));
$_SERVER["REQUEST_METHOD"] = "CLI";
require_once dirname(__DIR__) . "/include/conn.php";

$logDirectory = dirname(__DIR__) . "/logs";
if (!is_dir($logDirectory) && !mkdir($logDirectory, 0775, true) && !is_dir($logDirectory)) {
    throw new RuntimeException("Could not create the credit-delinquency log directory.");
}
$logFile = $logDirectory . "/credit-delinquency.log";

try {
    $conn->beginTransaction();

    $missingDueDates = $conn->query("
        SELECT a.id, a.reviewed_at, a.created_at,
               t.payment_duration, t.payment_unit
        FROM credit_applications a
        INNER JOIN finance_credit_tiers t ON t.id = a.credit_tier_id
        WHERE a.status = 'APPROVED'
          AND a.repayment_due_at IS NULL
        FOR UPDATE
    ")->fetchAll(PDO::FETCH_ASSOC);

    $setDueDate = $conn->prepare("
        UPDATE credit_applications
        SET repayment_due_at = :due_at
        WHERE id = :id AND status = 'APPROVED' AND repayment_due_at IS NULL
    ");
    $dueDatesSet = 0;
    foreach ($missingDueDates as $application) {
        $approvedAt = (string) ($application["reviewed_at"] ?: $application["created_at"]);
        $dueAt = credit_repayment_due_date(
            $approvedAt,
            (int) $application["payment_duration"],
            (string) $application["payment_unit"]
        );
        if ($dueAt === null) continue;
        $setDueDate->execute([":due_at" => $dueAt, ":id" => $application["id"]]);
        $dueDatesSet += $setDueDate->rowCount();
    }

    $updateOverdue = $conn->prepare("
        UPDATE credit_applications a
        INNER JOIN finance_credit_tiers t ON t.id = a.credit_tier_id
        LEFT JOIN (
            SELECT credit_application_id, SUM(amount) AS paid_amount
            FROM finance_payments
            WHERE status = 'RECONCILED' AND credit_application_id IS NOT NULL
            GROUP BY credit_application_id
        ) p ON p.credit_application_id = a.id
        SET a.overdue_at = CASE
            WHEN a.status = 'APPROVED'
             AND a.repayment_due_at IS NOT NULL
             AND DATE_ADD(a.repayment_due_at, INTERVAL GREATEST(t.grace_period, 0) DAY) < CURDATE()
             AND GREATEST(a.requested_limit - COALESCE(p.paid_amount, 0), 0) > 0
                THEN COALESCE(a.overdue_at, CURRENT_TIMESTAMP)
            ELSE NULL
        END
        WHERE a.status = 'APPROVED'
    ");
    $updateOverdue->execute();

    $overdueCount = (int) $conn->query("
        SELECT COUNT(*)
        FROM credit_applications a
        LEFT JOIN (
            SELECT credit_application_id, SUM(amount) AS paid_amount
            FROM finance_payments
            WHERE status = 'RECONCILED' AND credit_application_id IS NOT NULL
            GROUP BY credit_application_id
        ) p ON p.credit_application_id = a.id
        WHERE a.status = 'APPROVED'
          AND a.overdue_at IS NOT NULL
          AND GREATEST(a.requested_limit - COALESCE(p.paid_amount, 0), 0) > 0
    ")->fetchColumn();

    $conn->commit();
    $message = sprintf(
        "[%s] SUCCESS: Repayment terms updated. Due dates set: %d; overdue applications: %d.%s",
        date("Y-m-d H:i:s"),
        $dueDatesSet,
        $overdueCount,
        PHP_EOL
    );
    file_put_contents($logFile, $message, FILE_APPEND | LOCK_EX);
    echo $message;
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    $message = sprintf(
        "[%s] ERROR: Credit delinquency update failed. %s%s",
        date("Y-m-d H:i:s"),
        $e->getMessage(),
        PHP_EOL
    );
    file_put_contents($logFile, $message, FILE_APPEND | LOCK_EX);
    error_log(trim($message));
    exit(1);
}
