<?php

require_once __DIR__ . "/common.php";
finance_require_system_user();

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    finance_reply(true, "Method not allowed.", null, 405);
}

$id = trim((string)($_POST["id"] ?? ""));
$decision = strtoupper(trim((string)($_POST["decision"] ?? "")));
$invoiceId = trim((string)($_POST["invoice_id"] ?? ""));
if ($id === "" || !in_array($decision, ["RECONCILED", "UNALLOCATED", "FAILED"], true)) {
    finance_reply(true, "Choose a payment and a valid reconciliation outcome.", null, 422);
}

try {
    $conn->beginTransaction();
    $stmt = $conn->prepare("SELECT payment_reference, organisation_id, invoice_id, credit_application_id, amount, currency, method, proof_of_payment, created_by, status FROM finance_payments WHERE id = :id FOR UPDATE");
    $stmt->execute([":id" => $id]);
    $payment = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$payment || !in_array($payment["status"], ["PENDING", "UNALLOCATED"], true)) {
        $conn->rollBack();
        finance_reply(true, "This payment is missing or is no longer awaiting reconciliation.", null, 409);
    }
    if ($payment["method"] === "CARD") {
        $conn->rollBack();
        finance_reply(true, "Flutterwave payments are verified and reconciled automatically.", null, 422);
    }
    if ($decision === "RECONCILED" && ($payment["method"] !== "BANK_TRANSFER" || trim((string) $payment["proof_of_payment"]) === "")) {
        $conn->rollBack();
        finance_reply(true, "Only a bank transfer with submitted proof can be manually reconciled.", null, 422);
    }
    if ($decision === "RECONCILED") {
        $proofPath = (string) $payment["proof_of_payment"];
        $proofFile = dirname(__DIR__, 2) . "/uploads/" . $proofPath;
        if (!preg_match('#^payment-proofs/[a-f0-9]{48}\.(pdf|jpg|png|webp)$#', $proofPath) || !is_file($proofFile)) {
            $conn->rollBack();
            finance_reply(true, "The payment proof is missing. Ask the organisation to submit it again.", null, 422);
        }
    }

    $nextInvoiceId = $payment["credit_application_id"] ? null : ($invoiceId !== "" ? $invoiceId : ($payment["invoice_id"] ?: null));
    if ($decision === "RECONCILED") {
        if ($payment["credit_application_id"]) {
            $applicationStmt = $conn->prepare("SELECT organisation_id, requested_limit, status FROM credit_applications WHERE id = :id FOR UPDATE");
            $applicationStmt->execute([":id" => $payment["credit_application_id"]]);
            $application = $applicationStmt->fetch(PDO::FETCH_ASSOC);
            if (!$application || $application["status"] !== "APPROVED" || !hash_equals((string) $application["organisation_id"], (string) $payment["organisation_id"]) || strtoupper((string) $payment["currency"]) !== "NGN") {
                $conn->rollBack();
                finance_reply(true, "The approved credit application must belong to the payment's customer and remain available.", null, 422);
            }
            $sum = $conn->prepare("SELECT COALESCE(SUM(amount),0) FROM finance_payments WHERE credit_application_id = :application_id AND status IN ('PENDING', 'RECONCILED') AND id <> :payment_id");
            $sum->execute([":application_id" => $payment["credit_application_id"], ":payment_id" => $id]);
            if ((float)$payment["amount"] > (float)$application["requested_limit"] - (float)$sum->fetchColumn() + 0.00001) {
                $conn->rollBack();
                finance_reply(true, "This receipt would exceed the remaining credit application balance.", null, 422);
            }
        } else {
            if ($nextInvoiceId === null) {
                $conn->rollBack();
                finance_reply(true, "Match this payment to an invoice before reconciling it.", null, 422);
            }
            $invoiceStmt = $conn->prepare("SELECT amount FROM finance_invoices WHERE id = :id AND organisation_id = :organisation_id AND status = 'ISSUED' FOR UPDATE");
            $invoiceStmt->execute([":id" => $nextInvoiceId, ":organisation_id" => $payment["organisation_id"]]);
            $invoiceAmount = $invoiceStmt->fetchColumn();
            if ($invoiceAmount === false) {
                $conn->rollBack();
                finance_reply(true, "The invoice must belong to the payment's customer and remain open.", null, 422);
            }
            $sum = $conn->prepare("SELECT COALESCE(SUM(amount),0) FROM finance_payments WHERE invoice_id = :invoice_id AND status = 'RECONCILED' AND id <> :payment_id");
            $sum->execute([":invoice_id" => $nextInvoiceId, ":payment_id" => $id]);
            if ((float)$payment["amount"] > (float)$invoiceAmount - (float)$sum->fetchColumn() + 0.00001) {
                $conn->rollBack();
                finance_reply(true, "This receipt would exceed the remaining invoice balance.", null, 422);
            }
        }
    } elseif ($decision === "UNALLOCATED") {
        $nextInvoiceId = null;
    }

    $update = $conn->prepare("UPDATE finance_payments SET status = :status, invoice_id = :invoice_id WHERE id = :id");
    $update->execute([":status" => $decision, ":invoice_id" => $nextInvoiceId, ":id" => $id]);
    if ($decision === "RECONCILED" && !$payment["credit_application_id"]) finance_apply_storage_invoice_payment($conn, (string) $nextInvoiceId, (float) $payment["amount"], (string) $payment["payment_reference"], (string) $payment["created_by"], "Bank transfer approved by terminal finance");
    finance_audit($conn, (string)$my_details->id, "PAYMENT_RECONCILIATION_UPDATED", "FINANCE_PAYMENT", $id, $payment["payment_reference"], ["status" => $payment["status"], "invoice_id" => $payment["invoice_id"], "credit_application_id" => $payment["credit_application_id"]], ["status" => $decision, "invoice_id" => $nextInvoiceId, "credit_application_id" => $payment["credit_application_id"]]);
    $conn->commit();
    finance_reply(false, "Payment reconciliation updated.", ["status" => $decision, "invoice_id" => $nextInvoiceId]);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log("Finance payment reconciliation failed: " . $e->getMessage());
    finance_reply(true, "Could not update this payment.", null, 500);
}
