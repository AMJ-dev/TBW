<?php

if (defined("FINANCE_WEBHOOK_REQUEST") && FINANCE_WEBHOOK_REQUEST === true) {
    require_once dirname(__DIR__, 2) . "/include/set-header.php";
} else {
    require_once dirname(__DIR__, 2) . "/include/verify-user.php";
}

function finance_reply(bool $error, string $message, $code = null, int $status = 200): void
{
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
}

function finance_abort(string $message, int $status = 422): void
{
	global $conn;
	if ($conn instanceof PDO && $conn->inTransaction()) $conn->rollBack();
	finance_reply(true, $message, null, $status);
}

function finance_require_system_user(): void
{
	global $my_details;
	if (($my_details->account_type ?? "") !== "system") {
        finance_reply(true, "A terminal finance account is required for this action.", null, 403);
    }
}

function finance_uuid(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . "-" . substr($hex, 8, 4) . "-" . substr($hex, 12, 4) . "-" . substr($hex, 16, 4) . "-" . substr($hex, 20);
}

function finance_audit(PDO $conn, string $actorId, string $action, string $entityType, string $entityId, string $reference, array $old, array $new): void
{
    $stmt = $conn->prepare("INSERT INTO activity_logs (id, actor_id, category, action, entity_type, entity_id, entity_reference, description, old_values, new_values, ip_address, user_agent) VALUES (:id, :actor, 'FINANCE', :action, :entity_type, :entity_id, :reference, :description, :old_values, :new_values, :ip, :agent)");
    $stmt->execute([
        ":id" => finance_uuid(),
        ":actor" => $actorId,
        ":action" => $action,
        ":entity_type" => $entityType,
        ":entity_id" => $entityId,
        ":reference" => $reference,
        ":description" => "Finance record updated.",
        ":old_values" => json_encode($old, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ":new_values" => json_encode($new, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ":ip" => $_SERVER["REMOTE_ADDR"] ?? null,
        ":agent" => substr((string)($_SERVER["HTTP_USER_AGENT"] ?? ""), 0, 500)
    ]);
}

function finance_require_system_admin(): void
{
    global $my_details;
    if (($my_details->account_type ?? "") !== "system" || !(bool)($my_details->is_system_admin ?? false)) {
        finance_reply(true, "System administrator access is required.", null, 403);
    }
}

function finance_integration_credentials(PDO $conn, string $adapterKey): array
{
    global $INTEGRATION_ENCRYPTION_KEY;
    $adapterQuery = $conn->prepare("SELECT id, enabled FROM integration_adapters WHERE adapter_key = :adapter_key LIMIT 1");
    $adapterQuery->execute([":adapter_key" => $adapterKey]);
    $adapter = $adapterQuery->fetch(PDO::FETCH_ASSOC);
    if (!$adapter) return ["enabled" => false, "credentials" => []];

    $configuredKey = is_string($INTEGRATION_ENCRYPTION_KEY ?? null) ? $INTEGRATION_ENCRYPTION_KEY : "";
    $decodedKey = base64_decode($configuredKey, true);
    $key = $decodedKey !== false && strlen($decodedKey) === 32 ? $decodedKey : $configuredKey;
    if (strlen($key) !== 32) throw new RuntimeException("Integration encryption key is missing or invalid.");

    $query = $conn->prepare("SELECT field_key, encrypted_value FROM integration_credentials WHERE integration_id = :id");
    $query->execute([":id" => $adapter["id"]]);
    $credentials = [];
    foreach ($query->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $blob = base64_decode((string) $row["encrypted_value"], true);
        if ($blob === false || strlen($blob) < 29) continue;
        $value = openssl_decrypt(substr($blob, 28), "aes-256-gcm", $key, OPENSSL_RAW_DATA, substr($blob, 0, 12), substr($blob, 12, 16));
        if ($value !== false) $credentials[(string) $row["field_key"]] = $value;
    }
    return ["enabled" => (bool) $adapter["enabled"], "credentials" => $credentials];
}

function finance_bank_accounts(PDO $conn): array
{
    $config = finance_integration_credentials($conn, "bank_reconciliation");
    $accounts = json_decode((string) ($config["credentials"]["bank_accounts"] ?? "[]"), true);
    if (!is_array($accounts) || !array_is_list($accounts)) return [];
    $normalised = [];
    foreach ($accounts as $account) {
        if (!is_array($account)) continue;
        $country = strtoupper(trim((string) ($account["country"] ?? "NG")));
        if ($country === "NIGERIA") $country = "NG";
        $currency = strtoupper(trim((string) ($account["currency"] ?? "")));
        if ($country !== "NG" || ($currency !== "" && $currency !== "NGN")) continue;
        $bankName = trim((string) ($account["bank_name"] ?? $account["bankName"] ?? ""));
        $accountName = trim((string) ($account["account_name"] ?? $account["accountName"] ?? ""));
        $accountNumber = trim((string) ($account["account_number"] ?? $account["accountNumber"] ?? ""));
        if ($bankName === "" || $accountName === "" || $accountNumber === "") continue;
        $normalised[] = [
            "id" => (string) ($account["id"] ?? finance_uuid()),
            "country" => $country,
            "bank_name" => $bankName,
            "account_name" => $accountName,
            "account_number" => $accountNumber,
            "currency" => "NGN",
            "bank_code" => (string) ($account["bank_code"] ?? $account["bankCode"] ?? ""),
            "routing_number" => (string) ($account["routing_number"] ?? $account["routingNumber"] ?? ""),
            "swift_code" => (string) ($account["swift_code"] ?? $account["swiftCode"] ?? ""),
            "branch_name" => (string) ($account["branch_name"] ?? $account["branchName"] ?? ""),
            "branch_address" => (string) ($account["branch_address"] ?? $account["branchAddress"] ?? ""),
            "bank_address" => (string) ($account["bank_address"] ?? $account["bankAddress"] ?? ""),
            "account_type" => (string) ($account["account_type"] ?? $account["accountType"] ?? ""),
            "intermediary_bank" => (string) ($account["intermediary_bank"] ?? $account["intermediary_bank_name"] ?? $account["intermediaryBank"] ?? $account["intermediaryBankName"] ?? ""),
            "intermediary_swift_code" => (string) ($account["intermediary_swift_code"] ?? $account["intermediarySwiftCode"] ?? ""),
            "intermediary_bank_address" => (string) ($account["intermediary_bank_address"] ?? $account["intermediaryBankAddress"] ?? "")
        ];
    }
    return $normalised;
}

function finance_expire_stale_flutterwave_payments(PDO $conn): void
{
    $expire = $conn->prepare("UPDATE finance_payments SET status = 'FAILED' WHERE method = 'CARD' AND status = 'PENDING' AND created_at <= DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 15 MINUTE)");
    $expire->execute();
}

function finance_store_payment_proof(array $file): string
{
    if (!isset($file["error"]) || (int) $file["error"] !== UPLOAD_ERR_OK || !is_uploaded_file((string) ($file["tmp_name"] ?? ""))) {
        throw new InvalidArgumentException("Upload a proof of payment before submitting the bank transfer.");
    }
    $size = (int) ($file["size"] ?? 0);
    if ($size < 1 || $size > 10 * 1024 * 1024) throw new InvalidArgumentException("Payment proof must be no larger than 10 MB.");
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file((string) $file["tmp_name"]);
    $extensions = ["application/pdf" => "pdf", "image/jpeg" => "jpg", "image/png" => "png", "image/webp" => "webp"];
    if (!isset($extensions[$mime])) throw new InvalidArgumentException("Payment proof must be a PDF, JPEG, PNG, or WebP file.");
    $folder = dirname(__DIR__, 2) . "/uploads/payment-proofs";
    if (!is_dir($folder) && !mkdir($folder, 0750, true) && !is_dir($folder)) throw new RuntimeException("Could not create private payment proof storage.");
    $name = bin2hex(random_bytes(24)) . "." . $extensions[$mime];
    if (!move_uploaded_file((string) $file["tmp_name"], $folder . "/" . $name)) throw new RuntimeException("Could not store the payment proof.");
    return "payment-proofs/" . $name;
}

function finance_apply_storage_invoice_payment(PDO $conn, string $invoiceId, float $amount, string $paymentReference, string $actorId, string $note): void
{
    $items = $conn->prepare("SELECT storage_charge_id FROM finance_invoice_items WHERE invoice_id = :invoice_id AND storage_charge_id IS NOT NULL ORDER BY created_at, id FOR UPDATE");
    $items->execute([":invoice_id" => $invoiceId]);
    $chargeIds = $items->fetchAll(PDO::FETCH_COLUMN);
    if (!$chargeIds) return;

    $remaining = round($amount, 2);
    $chargeQuery = $conn->prepare("SELECT id, currency_code, amount_outstanding FROM storage_container_daily_charges WHERE id = :id FOR UPDATE");
    $allocationInsert = $conn->prepare("INSERT INTO storage_charge_allocations (id, daily_charge_id, amount, currency_code, payment_reference, allocation_note, allocated_at, created_by) VALUES (:id, :daily_charge_id, :amount, :currency_code, :payment_reference, :allocation_note, CURRENT_TIMESTAMP, :created_by)");
    $chargeUpdate = $conn->prepare("UPDATE storage_container_daily_charges SET amount_paid = amount_paid + :amount_paid, amount_outstanding = :new_outstanding, payment_status = :payment_status, paid_at = CASE WHEN :mark_paid = 1 THEN COALESCE(paid_at, CURRENT_TIMESTAMP) ELSE paid_at END WHERE id = :id");

    foreach ($chargeIds as $chargeId) {
        if ($remaining <= 0.00001) break;
        $chargeQuery->execute([":id" => $chargeId]);
        $charge = $chargeQuery->fetch(PDO::FETCH_ASSOC);
        if (!$charge) continue;
        $allocation = min($remaining, (float) $charge["amount_outstanding"]);
        if ($allocation <= 0.00001) continue;
        $allocationAmount = number_format($allocation, 2, ".", "");
        $newOutstanding = max(0, round((float) $charge["amount_outstanding"] - $allocation, 2));
        $allocationInsert->execute([
            ":id" => finance_uuid(),
            ":daily_charge_id" => $chargeId,
            ":amount" => $allocationAmount,
            ":currency_code" => (string) $charge["currency_code"],
            ":payment_reference" => $paymentReference,
            ":allocation_note" => mb_substr($note, 0, 500),
            ":created_by" => $actorId
        ]);
        $chargeUpdate->execute([
            ":amount_paid" => $allocationAmount,
            ":new_outstanding" => number_format($newOutstanding, 2, ".", ""),
            ":payment_status" => $newOutstanding <= 0.00001 ? "PAID" : "PARTIALLY_PAID",
            ":mark_paid" => $newOutstanding <= 0.00001 ? 1 : 0,
            ":id" => $chargeId
        ]);
        $remaining = round($remaining - $allocation, 2);
    }
    if ($remaining > 0.01) throw new RuntimeException("The overstay invoice could not be fully allocated to its storage charges.");
}
