<?php

require_once dirname(__DIR__) . "/finance/common.php";

header("Content-Type: application/json; charset=utf-8");
$organisationId = (string) ($my_details->organisation_id ?? "");
$actorId = (string) ($my_details->id ?? "");
if (($my_details->account_type ?? "") !== "organisation" || $organisationId === "" || $actorId === "") finance_reply(true, "An active organisation account is required.", null, 403);

$verification = $conn->prepare("SELECT verification_status FROM organisations WHERE id = :id LIMIT 1");
$verification->execute([":id" => $organisationId]);
if ($verification->fetchColumn() !== "verified") finance_reply(true, "The organisation must be verified before billing overstay charges.", null, 403);

$method = strtoupper((string) ($_SERVER["REQUEST_METHOD"] ?? "GET"));
if ($method === "GET") {
    try {
        $query = $conn->prepare("
            SELECT s.id AS shipment_id, s.shipment_reference, s.bill_of_lading,
                   COUNT(d.id) AS charge_count, SUM(d.amount_outstanding) AS amount_outstanding,
                   MIN(d.currency_code) AS currency
            FROM storage_container_daily_charges d
            INNER JOIN portal_shipments s ON s.id = d.shipment_id
            WHERE s.organisation_id = :organisation_id
              AND d.is_overstay = 1
              AND d.invoice_id IS NULL
              AND d.amount_outstanding > 0
              AND d.payment_status NOT IN ('PAID', 'WAIVED')
            GROUP BY s.id, s.shipment_reference, s.bill_of_lading
            ORDER BY s.shipment_reference, s.bill_of_lading
        ");
        $query->execute([":organisation_id" => $organisationId]);
        $shipments = $query->fetchAll(PDO::FETCH_ASSOC);
        foreach ($shipments as &$shipment) {
            $shipment["charge_count"] = (int) $shipment["charge_count"];
            $shipment["amount_outstanding"] = (float) $shipment["amount_outstanding"];
        }
        unset($shipment);
        finance_reply(false, "Uninvoiced overstay charges loaded.", ["shipments" => $shipments]);
    } catch (Throwable $e) {
        error_log("Portal overstay invoice options failed: " . $e->getMessage());
        finance_reply(true, "Could not load outstanding overstay charges.", null, 500);
    }
}

if ($method !== "POST") {
    header("Allow: GET, POST");
    finance_reply(true, "Method not allowed.", null, 405);
}

$shipmentId = trim((string) ($_POST["shipment_id"] ?? ""));
if (!preg_match('/^[0-9a-f-]{36}$/i', $shipmentId)) finance_reply(true, "Select a valid shipment.", null, 422);

try {
    $conn->beginTransaction();
    $shipmentQuery = $conn->prepare("SELECT id, shipment_reference, bill_of_lading FROM portal_shipments WHERE id = :shipment_id AND organisation_id = :organisation_id LIMIT 1 FOR UPDATE");
    $shipmentQuery->execute([":shipment_id" => $shipmentId, ":organisation_id" => $organisationId]);
    $shipment = $shipmentQuery->fetch(PDO::FETCH_ASSOC);
    if (!$shipment) finance_abort("Select a shipment belonging to your organisation.");

    $chargeQuery = $conn->prepare("
        SELECT d.id, d.shipment_id, d.container_id, d.container_no, d.container_size,
               d.storage_day, d.charge_date, d.daily_amount, d.amount_outstanding, d.currency_code
        FROM storage_container_daily_charges d
        WHERE d.shipment_id = :shipment_id
          AND d.is_overstay = 1
          AND d.invoice_id IS NULL
          AND d.amount_outstanding > 0
          AND d.payment_status NOT IN ('PAID', 'WAIVED')
        ORDER BY d.charge_date, d.container_no
        FOR UPDATE
    ");
    $chargeQuery->execute([":shipment_id" => $shipmentId]);
    $charges = $chargeQuery->fetchAll(PDO::FETCH_ASSOC);
    if (!$charges) finance_abort("This shipment has no uninvoiced overstay charges.");

    $currency = strtoupper((string) $charges[0]["currency_code"]);
    $totalCents = 0;
    foreach ($charges as $charge) {
        if (strtoupper((string) $charge["currency_code"]) !== $currency) finance_abort("This shipment contains overstay charges in more than one currency.", 409);
        $amount = (int) round((float) $charge["amount_outstanding"] * 100);
        if ($amount <= 0) finance_abort("An overstay charge has an invalid outstanding balance.", 409);
        $totalCents += $amount;
    }
    $amount = number_format($totalCents / 100, 2, ".", "");
    $invoiceId = finance_uuid();
    $invoiceNumber = "TRN-INV-" . date("Ymd") . "-" . strtoupper(bin2hex(random_bytes(4)));
    $shipmentReference = trim((string) ($shipment["shipment_reference"] ?? "")) ?: $shipmentId;
    $description = mb_substr("Overstay storage charges · " . $shipmentReference . " · " . count($charges) . " daily container charges", 0, 500);
    $dueAt = (new DateTimeImmutable("today"))->modify("+14 days")->format("Y-m-d");
    $insertInvoice = $conn->prepare("INSERT INTO finance_invoices (id, invoice_number, organisation_id, category, description, amount, currency, issued_at, due_at, created_by) VALUES (:id, :number, :organisation_id, 'Overstay', :description, :amount, :currency, CURRENT_DATE(), :due_at, :created_by)");
    $insertInvoice->execute([
        ":id" => $invoiceId,
        ":number" => $invoiceNumber,
        ":organisation_id" => $organisationId,
        ":description" => $description,
        ":amount" => $amount,
        ":currency" => $currency,
        ":due_at" => $dueAt,
        ":created_by" => $actorId
    ]);

    $insertItem = $conn->prepare("INSERT INTO finance_invoice_items (id, invoice_id, shipment_id, container_id, storage_charge_id, charge_key, charge_name, category, unit_basis, container_size, unit_quantity, unit_rate, amount, shipment_reference, bill_of_lading, container_no) VALUES (:id, :invoice_id, :shipment_id, :container_id, :storage_charge_id, 'overstay_storage', :charge_name, 'IMPORT', 'PER_CONTAINER', :container_size, 1, :unit_rate, :amount, :shipment_reference, :bill_of_lading, :container_no)");
    $markCharge = $conn->prepare("UPDATE storage_container_daily_charges SET invoice_id = :invoice_id WHERE id = :id AND invoice_id IS NULL");
    foreach ($charges as $charge) {
        $lineAmount = number_format((float) $charge["amount_outstanding"], 2, ".", "");
        $size = strtoupper(preg_replace('/[^a-z0-9]/i', '', (string) ($charge["container_size"] ?? "")) ?: "ALL");
        $insertItem->execute([
            ":id" => finance_uuid(),
            ":invoice_id" => $invoiceId,
            ":shipment_id" => $shipmentId,
            ":container_id" => $charge["container_id"],
            ":storage_charge_id" => $charge["id"],
            ":charge_name" => "Overstay storage · day " . (int) $charge["storage_day"] . " · " . (string) $charge["charge_date"],
            ":container_size" => $size,
            ":unit_rate" => $lineAmount,
            ":amount" => $lineAmount,
            ":shipment_reference" => $shipmentReference,
            ":bill_of_lading" => trim((string) ($shipment["bill_of_lading"] ?? "")) ?: null,
            ":container_no" => $charge["container_no"]
        ]);
        $markCharge->execute([":invoice_id" => $invoiceId, ":id" => $charge["id"]]);
        if ($markCharge->rowCount() !== 1) finance_abort("An overstay charge changed while the invoice was being created.", 409);
    }

    finance_audit($conn, $actorId, "OVERSTAY_INVOICE_CREATED", "FINANCE_INVOICE", $invoiceId, $invoiceNumber, [], [
        "shipment_id" => $shipmentId,
        "charge_count" => count($charges),
        "amount" => $amount,
        "currency" => $currency
    ]);
    $conn->commit();
    finance_reply(false, "Overstay charges invoiced and ready for payment.", [
        "id" => $invoiceId,
        "invoice_number" => $invoiceNumber,
        "amount" => (float) $amount,
        "currency" => $currency
    ], 201);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log("Portal overstay invoice creation failed: " . $e->getMessage());
    if ($e instanceof InvalidArgumentException) finance_reply(true, $e->getMessage(), null, 422);
    finance_reply(true, "Could not issue an invoice for these overstay charges.", null, 500);
}
