<?php

require_once dirname(__DIR__, 2) . "/include/verify-user.php";

header("Content-Type: application/json; charset=utf-8");

$reply = static function (int $status, bool $error, string $message, $code = null): void {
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
};

$requireOperationsPermission = static function () use ($conn, $my_details, $reply): void {
    if (($my_details->account_type ?? "") !== "system") {
        $reply(403, true, "Terminal operations access is required.");
    }
};

try {
    $requireOperationsPermission();
    $method = strtoupper((string) ($_SERVER["REQUEST_METHOD"] ?? "GET"));

    if ($method === "GET") {
        $policyQuery = $conn->query("
            SELECT hp.policy_key, hp.hold_type, hp.authority_required,
                   hp.reference_required, hp.release_reason_required
            FROM cargo_hold_policies hp
            INNER JOIN cargo_config_versions cv ON cv.id = hp.config_version_id
            WHERE cv.is_current = 1 AND hp.enabled = 1
            ORDER BY hp.sort_order ASC, hp.hold_type ASC
        ");
        $policies = $policyQuery->fetchAll(PDO::FETCH_ASSOC);
        foreach ($policies as &$policy) {
            $policy["authority_required"] = (bool) $policy["authority_required"];
            $policy["reference_required"] = (bool) $policy["reference_required"];
            $policy["release_reason_required"] = (bool) $policy["release_reason_required"];
        }
        unset($policy);

        $holdsQuery = $conn->query("
            SELECT
                h.id,
                h.shipment_id,
                s.shipment_reference,
                s.consignee,
                o.organisation_name AS organisation,
                h.container_id,
                COALESCE(c.container_no, h.container_no_snapshot) AS container_no,
                h.container_no_snapshot,
                h.container_scoped,
                h.policy_key,
                h.hold_type,
                h.reason,
                h.release_reason_required,
                h.authority_name,
                h.authority_reference,
                h.placed_at,
                h.released_at,
                h.release_reason,
                placed.full_name AS placed_by_name,
                released.full_name AS released_by_name
            FROM portal_shipment_holds h
            INNER JOIN portal_shipments s ON s.id = h.shipment_id
            LEFT JOIN organisations o ON o.id = s.organisation_id
            LEFT JOIN portal_shipment_containers c ON c.id = h.container_id
            LEFT JOIN users placed ON placed.id = h.placed_by
            LEFT JOIN users released ON released.id = h.released_by
            ORDER BY h.released_at IS NULL DESC, h.placed_at DESC
            LIMIT 1000
        ");
        $holds = $holdsQuery->fetchAll(PDO::FETCH_ASSOC);
        foreach ($holds as &$hold) {
            $hold["status"] = $hold["released_at"] === null ? "Active" : "Released";
            $hold["release_reason_required"] = (bool) $hold["release_reason_required"];
            $hold["container_scoped"] = (bool) $hold["container_scoped"];
        }
        unset($hold);

        $reply(200, false, "Cargo holds loaded.", ["policies" => $policies, "holds" => $holds]);
    }

    if ($method !== "POST") {
        header("Allow: GET, POST");
        $reply(405, true, "Method not allowed.");
    }

    $containerNumber = strtoupper(trim((string) ($_POST["container_no"] ?? "")));
    $policyKey = trim((string) ($_POST["policy_key"] ?? ""));
    $reason = trim((string) ($_POST["reason"] ?? ""));
    $authorityName = trim((string) ($_POST["authority_name"] ?? ""));
    $authorityReference = trim((string) ($_POST["authority_reference"] ?? ""));

    if ($containerNumber === "" || strlen($containerNumber) > 50 || $policyKey === "" || strlen($policyKey) > 80) {
        $reply(422, true, "Select a cargo container and hold type.");
    }
    if (strlen($reason) < 5 || strlen($reason) > 1000) {
        $reply(422, true, "Enter a hold reason between 5 and 1000 characters.");
    }

    $conn->beginTransaction();

    $targetQuery = $conn->prepare("
        SELECT c.id AS container_id, c.container_no, c.shipment_id, s.shipment_reference
        FROM portal_shipment_containers c
        INNER JOIN portal_shipments s ON s.id = c.shipment_id
        WHERE UPPER(TRIM(c.container_no)) = :container_no
          AND c.gate_out_at IS NULL
          AND c.status NOT IN ('GATE_OUT','TRANSFERRED_OUT','RETURNED_RE_EXPORTED','CANCELLED')
          AND s.status NOT IN ('CANCELLED','REJECTED')
        ORDER BY c.updated_at DESC
        LIMIT 2
        FOR UPDATE
    ");
    $targetQuery->execute([":container_no" => $containerNumber]);
    $targets = $targetQuery->fetchAll(PDO::FETCH_ASSOC);
    if (count($targets) === 0) {
        $conn->rollBack();
        $reply(404, true, "An active terminal container with that number was not found.");
    }
    if (count($targets) > 1) {
        $conn->rollBack();
        $reply(409, true, "More than one active terminal record uses that container number. Resolve the duplicate before placing a hold.");
    }
    $target = $targets[0];

    $policyQuery = $conn->prepare("
        SELECT cv.id AS config_version_id, hp.policy_key, hp.hold_type,
               hp.authority_required, hp.reference_required, hp.release_reason_required
        FROM cargo_hold_policies hp
        INNER JOIN cargo_config_versions cv ON cv.id = hp.config_version_id
        WHERE cv.is_current = 1 AND hp.enabled = 1 AND hp.policy_key = :policy_key
        LIMIT 1
    ");
    $policyQuery->execute([":policy_key" => $policyKey]);
    $policy = $policyQuery->fetch(PDO::FETCH_ASSOC);
    if (!$policy) {
        $conn->rollBack();
        $reply(422, true, "That hold type is not enabled in the current cargo policy.");
    }
    if ((bool) $policy["authority_required"] && $authorityName === "") {
        $conn->rollBack();
        $reply(422, true, "Enter the authority responsible for this hold.");
    }
    if ((bool) $policy["reference_required"] && $authorityReference === "") {
        $conn->rollBack();
        $reply(422, true, "Enter the authority reference for this hold.");
    }
    if (strlen($authorityName) > 150 || strlen($authorityReference) > 150) {
        $conn->rollBack();
        $reply(422, true, "Authority details cannot exceed 150 characters.");
    }

    $activeQuery = $conn->prepare("
        SELECT id
        FROM portal_shipment_holds
        WHERE shipment_id = :shipment_id
          AND released_at IS NULL
          AND ((container_scoped = 0 AND container_id IS NULL) OR container_id = :container_id)
        LIMIT 1
        FOR UPDATE
    ");
    $activeQuery->execute([
        ":shipment_id" => $target["shipment_id"],
        ":container_id" => $target["container_id"]
    ]);
    if ($activeQuery->fetchColumn()) {
        $conn->rollBack();
        $reply(409, true, "An active hold already applies to this container.");
    }

    $holdId = generateId();
    $insert = $conn->prepare("
        INSERT INTO portal_shipment_holds (
            id, shipment_id, container_id, container_scoped, container_no_snapshot, config_version_id, policy_key, hold_type,
            reason, authority_name, authority_reference, authority_required,
            reference_required, release_reason_required, placed_by, placed_at
        ) VALUES (
            :id, :shipment_id, :container_id, 1, :container_no_snapshot, :config_version_id, :policy_key, :hold_type,
            :reason, :authority_name, :authority_reference, :authority_required,
            :reference_required, :release_reason_required, :placed_by, CURRENT_TIMESTAMP
        )
    ");
    $insert->execute([
        ":id" => $holdId,
        ":shipment_id" => $target["shipment_id"],
        ":container_id" => $target["container_id"],
        ":container_no_snapshot" => $containerNumber,
        ":config_version_id" => $policy["config_version_id"],
        ":policy_key" => $policy["policy_key"],
        ":hold_type" => $policy["hold_type"],
        ":reason" => $reason,
        ":authority_name" => $authorityName === "" ? null : $authorityName,
        ":authority_reference" => $authorityReference === "" ? null : $authorityReference,
        ":authority_required" => (int) $policy["authority_required"],
        ":reference_required" => (int) $policy["reference_required"],
        ":release_reason_required" => (int) $policy["release_reason_required"],
        ":placed_by" => (string) $my_details->id
    ]);

    $audit = $conn->prepare("
        INSERT INTO activity_logs (
            id, actor_id, category, action, entity_type, entity_id, entity_reference,
            description, reason, old_values, new_values, metadata, severity, created_at
        ) VALUES (
            :id, :actor_id, 'SHIPMENT', 'SHIPMENT_HOLD_PLACED', 'SHIPMENT_HOLD', :entity_id, :reference,
            'Operational cargo hold placed.', :reason, NULL, :new_values, :metadata, 'WARNING', CURRENT_TIMESTAMP
        )
    ");
    $audit->execute([
        ":id" => generateId(),
        ":actor_id" => (string) $my_details->id,
        ":entity_id" => $holdId,
        ":reference" => (string) ($target["shipment_reference"] ?? $containerNumber),
        ":reason" => $reason,
        ":new_values" => json_encode(["container_no" => $containerNumber, "hold_type" => $policy["hold_type"]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ":metadata" => json_encode(["shipment_id" => $target["shipment_id"], "container_id" => $target["container_id"], "policy_key" => $policyKey], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)
    ]);

    $conn->commit();
    $reply(201, false, "Cargo hold placed.", ["id" => $holdId, "shipment_id" => $target["shipment_id"], "shipment_reference" => $target["shipment_reference"], "container_no" => $containerNumber]);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    error_log("Operations hold request failed: " . $e->getMessage());
    $reply(500, true, "Could not complete the hold request.");
}
