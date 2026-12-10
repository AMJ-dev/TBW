<?php

require_once dirname(__DIR__, 2) . "/include/conn.php";
require_once dirname(__DIR__, 2) . "/include/rate-limit/non-auth.php";

$reply = static function (bool $error, string $message, ?array $code = null, int $httpStatus = 200): void {
    http_response_code($httpStatus);
    echo json_encode([
        "status" => $httpStatus,
        "error" => $error,
        "success" => !$error,
        "message" => $message,
        "data" => $error ? $message : true,
        "code" => $code
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
};

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "GET") {
    header("Allow: GET");
    $reply(true, "Method not allowed.", null, 405);
}

$referenceInput = $_GET["ref"] ?? "";
if (!is_string($referenceInput)) {
    $reply(true, "Enter a valid container, bill of lading, or terminal reference.", null, 422);
}
$reference = strtoupper(trim($referenceInput));
if ($reference === "" || strlen($reference) > 100 || !preg_match("/^[A-Z0-9][A-Z0-9 ._\/-]*$/", $reference)) {
    $reply(true, "Enter a valid container, bill of lading, or terminal reference.", null, 422);
}

$statusLabels = [
    "EXPECTED" => "Expected",
    "PARTIALLY_SCHEDULED" => "Collection booking in progress",
    "SCHEDULED" => "Collection booked",
    "PARTIALLY_GATED_IN" => "Arrival in progress",
    "GATED_IN" => "Arrived at terminal",
    "PARTIALLY_RECEIVED" => "Receiving in progress",
    "RECEIVED" => "Received",
    "PARTIALLY_STORED" => "Storage positioning in progress",
    "STORED" => "In storage",
    "EXAMINATION_SCHEDULED" => "Examination scheduled",
    "UNDER_EXAMINATION" => "Under examination",
    "EXAMINATION_COMPLETE" => "Examination complete",
    "CHARGES_PENDING" => "Charges pending",
    "CHARGES_SETTLED" => "Charges settled",
    "RELEASE_AUTHORISED" => "Released for collection",
    "PARTIALLY_GATED_OUT" => "Collection in progress",
    "GATED_OUT" => "Collected",
    "IN_TRANSIT" => "In transit to terminal",
    "TRANSFERRED_OUT" => "Transferred",
    "RETURNED_RE_EXPORTED" => "Returned or re-exported",
    "COMPLETED" => "Closed"
];

$nextSteps = [
    "EXPECTED" => "Arrival and receiving at the terminal",
    "PARTIALLY_GATED_IN" => "Receiving and tally",
    "GATED_IN" => "Receiving and tally",
    "PARTIALLY_RECEIVED" => "Receiving and tally",
    "RECEIVED" => "Storage positioning",
    "PARTIALLY_STORED" => "Storage positioning",
    "STORED" => "Documentation and operational coordination",
    "EXAMINATION_SCHEDULED" => "Examination coordination",
    "UNDER_EXAMINATION" => "Examination outcome recording",
    "EXAMINATION_COMPLETE" => "Charge settlement and release checks",
    "CHARGES_PENDING" => "Settle terminal charges",
    "CHARGES_SETTLED" => "Collection booking and release checks",
    "RELEASE_AUTHORISED" => "Book collection",
    "PARTIALLY_GATED_OUT" => "Collection completion",
    "GATED_OUT" => "Consignment closeout",
    "COMPLETED" => "No further action"
];

try {
    $lookup = $conn->prepare("
        SELECT
            s.id,
            s.shipment_reference,
            s.status,
            s.updated_at,
            (
                SELECT c.container_no
                FROM portal_shipment_containers c
                WHERE c.shipment_id = s.id
                  AND UPPER(c.container_no) = :container_reference
                LIMIT 1
            ) AS matched_container
        FROM portal_shipments s
        WHERE (
            UPPER(COALESCE(s.shipment_reference, '')) = :shipment_reference
            OR UPPER(COALESCE(s.bill_of_lading, '')) = :bill_of_lading
            OR EXISTS (
                SELECT 1
                FROM portal_shipment_containers c
                WHERE c.shipment_id = s.id
                  AND UPPER(c.container_no) = :container_match
            )
        )
          AND s.status NOT IN ('DRAFT', 'PENDING_REVIEW', 'CHANGES_REQUESTED', 'REJECTED', 'CANCELLED')
        ORDER BY s.updated_at DESC
        LIMIT 1
    ");
    $lookup->execute([
        ":container_reference" => $reference,
        ":shipment_reference" => $reference,
        ":bill_of_lading" => $reference,
        ":container_match" => $reference
    ]);
    $shipment = $lookup->fetch(PDO::FETCH_ASSOC);

    if (!$shipment) {
        $reply(true, "We couldn't find that reference. Check it and try again.", null, 404);
    }

    $currentStatus = strtoupper((string)$shipment["status"]);
    $eventsQuery = $conn->prepare("
        SELECT new_values, created_at
        FROM activity_logs
        WHERE entity_type = 'SHIPMENT'
          AND entity_id = :shipment_id
          AND action = 'SHIPMENT_STATUS_CHANGED'
        ORDER BY created_at DESC
        LIMIT 20
    ");
    $eventsQuery->execute([":shipment_id" => $shipment["id"]]);
    $events = [];
    foreach (array_reverse($eventsQuery->fetchAll(PDO::FETCH_ASSOC)) as $event) {
        $values = json_decode((string)($event["new_values"] ?? ""), true);
        $eventStatus = strtoupper((string)($values["status"] ?? ""));
        if (!isset($statusLabels[$eventStatus])) {
            continue;
        }
        if ($events && end($events)["status"] === $eventStatus) {
            continue;
        }
        $events[] = [
            "status" => $eventStatus,
            "label" => $statusLabels[$eventStatus],
            "occurred_at" => (string)$event["created_at"]
        ];
    }

    $currentLabel = $statusLabels[$currentStatus] ?? "In progress";
    if (!$events || end($events)["status"] !== $currentStatus) {
        $events[] = [
            "status" => $currentStatus ?: "IN_PROGRESS",
            "label" => $currentLabel,
            "occurred_at" => (string)$shipment["updated_at"]
        ];
    }

    $statusTone = in_array($currentStatus, ["GATED_OUT", "COMPLETED", "RELEASE_AUTHORISED", "CHARGES_SETTLED"], true)
        ? "success"
        : (in_array($currentStatus, ["CHARGES_PENDING", "UNDER_EXAMINATION"], true) ? "warning" : "info");
    $publicEvents = array_map(static function (array $event): array {
        return ["label" => $event["label"], "occurred_at" => $event["occurred_at"]];
    }, $events);

    $reply(false, "Cargo status retrieved.", [
        "terminal_reference" => (string)($shipment["shipment_reference"] ?? ""),
        "matched_container" => $shipment["matched_container"] ?: null,
        "status_label" => $currentLabel,
        "status_tone" => $statusTone,
        "updated_at" => (string)$shipment["updated_at"],
        "next_step" => $nextSteps[$currentStatus] ?? "Contact operations for the next step",
        "timeline" => $publicEvents
    ]);
} catch (Throwable $e) {
    error_log("Public tracking lookup failed: " . $e->getMessage());
    $reply(true, "Tracking is temporarily unavailable. Please try again shortly.", null, 503);
}
