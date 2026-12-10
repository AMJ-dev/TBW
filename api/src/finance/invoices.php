<?php

require_once __DIR__ . "/common.php";
finance_require_system_user();

$method = strtoupper((string) ($_SERVER["REQUEST_METHOD"] ?? "GET"));
if ($method === "GET") {
    try {
        $stmt = $conn->query("SELECT i.id, i.invoice_number, i.organisation_id, o.organisation_name AS customer, i.category, i.description, i.amount, i.currency, i.issued_at, i.due_at, i.status, COALESCE(p.paid_amount, 0) AS paid_amount, (i.amount - COALESCE(p.paid_amount, 0)) AS balance FROM finance_invoices i INNER JOIN organisations o ON o.id = i.organisation_id LEFT JOIN (SELECT invoice_id, SUM(amount) AS paid_amount FROM finance_payments WHERE status = 'RECONCILED' AND invoice_id IS NOT NULL GROUP BY invoice_id) p ON p.invoice_id = i.id ORDER BY i.issued_at DESC, i.created_at DESC LIMIT 1000");
        $invoices = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($invoices as &$invoice) {
            foreach (["amount", "paid_amount", "balance"] as $field) $invoice[$field] = (float) $invoice[$field];
            $balance = $invoice["balance"];
            $invoice["display_status"] = $invoice["status"] === "VOID" ? "Void" : ($balance <= 0 ? "Paid" : ($invoice["paid_amount"] > 0 ? "Partially paid" : ($invoice["due_at"] < date("Y-m-d") ? "Overdue" : "Issued")));
            $invoice["items"] = [];
        }
        unset($invoice);

        $invoiceIds = array_column($invoices, "id");
        if ($invoiceIds) {
            $placeholders = implode(",", array_fill(0, count($invoiceIds), "?"));
            $itemQuery = $conn->prepare("SELECT invoice_id, charge_name, category, unit_basis, container_size, unit_quantity, unit_rate, amount, shipment_reference, bill_of_lading, container_no FROM finance_invoice_items WHERE invoice_id IN ($placeholders) ORDER BY created_at, container_no");
            $itemQuery->execute($invoiceIds);
            $itemsByInvoice = [];
            foreach ($itemQuery->fetchAll(PDO::FETCH_ASSOC) as $item) {
                foreach (["unit_quantity", "unit_rate", "amount"] as $field) $item[$field] = (float) $item[$field];
                $itemsByInvoice[(string) $item["invoice_id"]][] = $item;
            }
            foreach ($invoices as &$invoice) $invoice["items"] = $itemsByInvoice[(string) $invoice["id"]] ?? [];
            unset($invoice);
        }

        $orgStmt = $conn->query("SELECT id, organisation_name AS name FROM organisations WHERE verification_status = 'verified' AND organisation_type IN ('importer','agent') ORDER BY organisation_name");
        $shipmentStmt = $conn->query("SELECT s.id, s.organisation_id, o.organisation_name AS customer, s.shipment_reference, s.shipment_type, s.bill_of_lading, s.status FROM portal_shipments s INNER JOIN organisations o ON o.id = s.organisation_id WHERE o.verification_status = 'verified' AND o.organisation_type IN ('importer','agent') AND s.status NOT IN ('DRAFT','REJECTED','CANCELLED') ORDER BY s.created_at DESC");
        $shipments = $shipmentStmt->fetchAll(PDO::FETCH_ASSOC);
        $shipmentIds = array_column($shipments, "id");
        $containers = [];
        if ($shipmentIds) {
            $placeholders = implode(",", array_fill(0, count($shipmentIds), "?"));
            $containerStmt = $conn->prepare("SELECT c.id, c.shipment_id, c.container_no, c.size FROM portal_shipment_containers c WHERE c.shipment_id IN ($placeholders) ORDER BY c.created_at, c.container_no");
            $containerStmt->execute($shipmentIds);
            $containers = $containerStmt->fetchAll(PDO::FETCH_ASSOC);
        }

        $ruleStmt = $conn->query("SELECT charge_key, charge_name, category, unit_basis, container_size, amount, currency FROM finance_charge_rules WHERE is_active = 1 ORDER BY category, charge_name, CASE container_size WHEN '20FT' THEN 1 WHEN '40FT' THEN 2 ELSE 3 END");
        $rules = $ruleStmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rules as &$rule) $rule["amount"] = (float) $rule["amount"];
        unset($rule);

        finance_reply(false, "Invoice ledger loaded.", [
            "invoices" => $invoices,
            "organisations" => $orgStmt->fetchAll(PDO::FETCH_ASSOC),
            "shipments" => $shipments,
            "containers" => $containers,
            "charge_rules" => $rules
        ]);
    } catch (Throwable $e) {
        error_log("Finance invoice ledger load failed: " . $e->getMessage());
        finance_reply(true, "Could not load the invoice ledger and billing options.", null, 500);
    }
}

if ($method !== "POST") {
    header("Allow: GET, POST");
    finance_reply(true, "Method not allowed.", null, 405);
}

$organisationId = trim((string) ($_POST["organisation_id"] ?? ""));
$shipmentId = trim((string) ($_POST["shipment_id"] ?? ""));
$chargeKey = trim((string) ($_POST["charge_key"] ?? ""));
$containerIdsRaw = (string) ($_POST["container_ids"] ?? "[]");
$dueAt = trim((string) ($_POST["due_at"] ?? ""));
$containerIds = json_decode($containerIdsRaw, true);
$dueDate = DateTime::createFromFormat("!Y-m-d", $dueAt);

if (
    $organisationId === "" ||
    $shipmentId === "" ||
    !preg_match('/^[a-z0-9_]{1,80}$/i', $chargeKey) ||
    !is_array($containerIds) ||
    count($containerIds) > 250 ||
    !$dueDate ||
    $dueDate->format("Y-m-d") !== $dueAt
) {
    finance_reply(true, "Select a customer, shipment, charge, and valid due date.", null, 422);
}

foreach ($containerIds as $containerId) {
    if (!is_string($containerId) || !preg_match('/^[0-9a-f-]{36}$/i', $containerId)) {
        finance_reply(true, "Select valid containers from the shipment.", null, 422);
    }
}
if (count(array_unique($containerIds)) !== count($containerIds)) {
    finance_reply(true, "A container can only be selected once on an invoice.", null, 422);
}

try {
    $conn->beginTransaction();

    $shipmentQuery = $conn->prepare("SELECT s.id, s.organisation_id, s.shipment_reference, s.shipment_type, s.bill_of_lading, s.status, o.organisation_name FROM portal_shipments s INNER JOIN organisations o ON o.id = s.organisation_id WHERE s.id = :shipment_id AND s.organisation_id = :organisation_id AND o.verification_status = 'verified' AND o.organisation_type IN ('importer','agent') AND s.status NOT IN ('DRAFT','REJECTED','CANCELLED') LIMIT 1 FOR UPDATE");
    $shipmentQuery->execute([":shipment_id" => $shipmentId, ":organisation_id" => $organisationId]);
    $shipment = $shipmentQuery->fetch(PDO::FETCH_ASSOC);
    if (!$shipment) finance_abort("Select an active shipment belonging to the chosen verified organisation.");

    $shipmentType = strtoupper((string) $shipment["shipment_type"]);
    $shipmentCategory = str_contains($shipmentType, "TRANS") ? "TRANSFER" : (str_contains($shipmentType, "EXPORT") ? "EXPORT" : "IMPORT");
    $ruleQuery = $conn->prepare("SELECT charge_key, charge_name, category, unit_basis, container_size, amount, currency FROM finance_charge_rules WHERE charge_key = :charge_key AND is_active = 1 ORDER BY container_size FOR UPDATE");
    $ruleQuery->execute([":charge_key" => $chargeKey]);
    $rules = $ruleQuery->fetchAll(PDO::FETCH_ASSOC);
    if (!$rules) finance_abort("This charge is not currently configured for invoicing.");
    if ((string) $rules[0]["category"] !== $shipmentCategory) {
        finance_abort("Choose a charge that matches the selected shipment type.");
    }

    $ruleBySize = [];
    foreach ($rules as $rule) $ruleBySize[strtoupper((string) $rule["container_size"])] = $rule;
    $unitBasis = (string) $rules[0]["unit_basis"];
    $billingLines = [];

    if ($unitBasis === "PER_BILL_OF_LADING") {
        if ($containerIds) finance_abort("This documentation charge is billed once against the shipment bill of lading.");
        $billOfLading = trim((string) ($shipment["bill_of_lading"] ?? ""));
        if ($billOfLading === "") finance_abort("The selected shipment needs a bill of lading before documentation can be invoiced.");
        $rule = $ruleBySize["ALL"] ?? null;
        if (!$rule) finance_abort("This bill-of-lading charge has no configured rate.", 500);
        $billingLines[] = ["rule" => $rule, "container" => null, "size" => "ALL"];
    } elseif ($unitBasis === "PER_CONTAINER") {
        if (!$containerIds) finance_abort("Select at least one container for this per-container charge.");
        $placeholders = [];
        $params = [":shipment_id" => $shipmentId];
        foreach ($containerIds as $index => $containerId) {
            $key = ":container_" . $index;
            $placeholders[] = $key;
            $params[$key] = $containerId;
        }
        $containerQuery = $conn->prepare("SELECT id, container_no, size FROM portal_shipment_containers WHERE shipment_id = :shipment_id AND id IN (" . implode(",", $placeholders) . ") ORDER BY created_at, container_no FOR UPDATE");
        $containerQuery->execute($params);
        $selectedContainers = $containerQuery->fetchAll(PDO::FETCH_ASSOC);
        if (count($selectedContainers) !== count($containerIds)) finance_abort("Every selected container must belong to this shipment.");

        foreach ($selectedContainers as $container) {
            $sizeValue = strtoupper(preg_replace('/[^a-z0-9]/i', '', (string) ($container["size"] ?? "")) ?? "");
            $size = str_starts_with($sizeValue, "20") ? "20FT" : (str_starts_with($sizeValue, "40") ? "40FT" : "");
            $rule = ($size !== "" ? ($ruleBySize[$size] ?? null) : null) ?? ($ruleBySize["ALL"] ?? null);
            if (!$rule) finance_abort("No configured rate matches container " . (string) $container["container_no"] . " (" . (string) ($container["size"] ?? "unknown size") . ").");
            $billingLines[] = ["rule" => $rule, "container" => $container, "size" => $size !== "" ? $size : "ALL"];
        }
    } else {
        finance_abort("The selected charge has an unsupported billing basis.", 500);
    }

    $totalCents = 0;
    foreach ($billingLines as &$line) {
        $rate = (float) $line["rule"]["amount"];
        if (!is_finite($rate) || $rate <= 0) finance_abort("The selected charge does not have a billable configured rate.");
        $rate = number_format($rate, 2, ".", "");
        $line["rate"] = $rate;
        $line["line_amount"] = $rate;
        $totalCents += (int) round((float) $rate * 100);

        $containerId = $line["container"]["id"] ?? null;
        $duplicateQuery = $conn->prepare("SELECT ii.id FROM finance_invoice_items ii INNER JOIN finance_invoices i ON i.id = ii.invoice_id WHERE ii.shipment_id = :shipment_id AND ii.charge_key = :charge_key AND " . ($containerId === null ? "ii.container_id IS NULL" : "ii.container_id = :container_id") . " AND i.status <> 'VOID' LIMIT 1");
        $duplicateParams = [":shipment_id" => $shipmentId, ":charge_key" => $chargeKey];
        if ($containerId !== null) $duplicateParams[":container_id"] = $containerId;
        $duplicateQuery->execute($duplicateParams);
        if ($duplicateQuery->fetchColumn()) {
            $target = $line["container"]["container_no"] ?? "bill of lading";
            finance_abort("" . $line["rule"]["charge_name"] . " has already been invoiced for " . $target . ".");
        }
    }
    unset($line);

    if ($totalCents <= 0) finance_abort("The invoice total must be greater than zero.");
    $amount = number_format($totalCents / 100, 2, ".", "");
    $invoiceId = finance_uuid();
    $invoiceNumber = "TRN-INV-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(3)));
    $categoryLabel = ucfirst(strtolower($shipmentCategory));
    $shipmentReference = trim((string) ($shipment["shipment_reference"] ?? "")) ?: $shipmentId;
    $chargeName = (string) $rules[0]["charge_name"];
    $description = $chargeName . " · " . $shipmentReference;
    if ($unitBasis === "PER_BILL_OF_LADING") {
        $description .= " · B/L " . trim((string) $shipment["bill_of_lading"]);
    } else {
        $description .= " · " . count($billingLines) . (count($billingLines) === 1 ? " container" : " containers");
    }
    $description = mb_substr($description, 0, 500);

    $insertInvoice = $conn->prepare("INSERT INTO finance_invoices (id, invoice_number, organisation_id, category, description, amount, currency, issued_at, due_at, created_by) VALUES (:id, :number, :organisation_id, :category, :description, :amount, :currency, CURRENT_DATE(), :due_at, :created_by)");
    $insertInvoice->execute([
        ":id" => $invoiceId,
        ":number" => $invoiceNumber,
        ":organisation_id" => $organisationId,
        ":category" => $categoryLabel,
        ":description" => $description,
        ":amount" => $amount,
        ":currency" => (string) $rules[0]["currency"],
        ":due_at" => $dueAt,
        ":created_by" => (string) $my_details->id
    ]);

    $insertItem = $conn->prepare("INSERT INTO finance_invoice_items (id, invoice_id, shipment_id, container_id, charge_key, charge_name, category, unit_basis, container_size, unit_quantity, unit_rate, amount, shipment_reference, bill_of_lading, container_no) VALUES (:id, :invoice_id, :shipment_id, :container_id, :charge_key, :charge_name, :category, :unit_basis, :container_size, 1, :unit_rate, :amount, :shipment_reference, :bill_of_lading, :container_no)");
    $auditLines = [];
    foreach ($billingLines as $line) {
        $container = $line["container"];
        $insertItem->execute([
            ":id" => finance_uuid(),
            ":invoice_id" => $invoiceId,
            ":shipment_id" => $shipmentId,
            ":container_id" => $container["id"] ?? null,
            ":charge_key" => $chargeKey,
            ":charge_name" => (string) $line["rule"]["charge_name"],
            ":category" => $shipmentCategory,
            ":unit_basis" => $unitBasis,
            ":container_size" => $line["size"],
            ":unit_rate" => $line["rate"],
            ":amount" => $line["line_amount"],
            ":shipment_reference" => $shipmentReference,
            ":bill_of_lading" => trim((string) ($shipment["bill_of_lading"] ?? "")) ?: null,
            ":container_no" => $container["container_no"] ?? null
        ]);
        $auditLines[] = ["container_no" => $container["container_no"] ?? null, "size" => $line["size"], "rate" => $line["rate"]];
    }

    finance_audit($conn, (string) $my_details->id, "INVOICE_ISSUED", "FINANCE_INVOICE", $invoiceId, $invoiceNumber, [], [
        "organisation_id" => $organisationId,
        "shipment_id" => $shipmentId,
        "shipment_reference" => $shipmentReference,
        "bill_of_lading" => $shipment["bill_of_lading"],
        "charge_key" => $chargeKey,
        "category" => $categoryLabel,
        "amount" => $amount,
        "currency" => (string) $rules[0]["currency"],
        "due_at" => $dueAt,
        "lines" => $auditLines
    ]);
    $conn->commit();
    finance_reply(false, "Invoice issued against the shipment.", ["id" => $invoiceId, "invoice_number" => $invoiceNumber, "amount" => (float) $amount], 201);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log("Finance invoice create failed: " . $e->getMessage());
    finance_reply(true, "Could not issue this invoice. Check the shipment, containers, and configured charge.", null, 500);
}
