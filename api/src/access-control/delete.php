<?php
require_once dirname(__DIR__, 2) . "/include/verify-user.php";
require_once dirname(__DIR__, 2) . "/include/access-control.php";

try {
    if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") throw new RuntimeException("Method not allowed.");
    $body = access_control_json_body();
    $scope = ($my_details->account_type ?? "") === "system" ? "system" : "organisation";
    access_control_require_group_page_action($conn, $my_details, "delete");
    $id = trim((string)($body["id"] ?? ""));
    $confirmName = trim((string)($body["confirm_name"] ?? ""));
    $organisationId = $scope === "organisation" ? (string)($my_details->organisation_id ?? "") : null;
    $query = $conn->prepare("SELECT name FROM access_groups WHERE id = :id AND scope = :scope AND (organisation_id <=> :organisation_id) LIMIT 1");
    $query->execute([":id" => $id, ":scope" => $scope, ":organisation_id" => $organisationId]);
    $name = $query->fetchColumn();
    if (!$name) throw new RuntimeException("Access group was not found.");
    if ($confirmName !== $name) throw new RuntimeException("Type the access group name exactly to confirm deletion.");
    $conn->beginTransaction();
    $conn->prepare("UPDATE users SET access_group_id = NULL, access_control_enabled = 1 WHERE access_group_id = :id")->execute([":id" => $id]);
    $conn->prepare("DELETE FROM access_groups WHERE id = :id")->execute([":id" => $id]);
    $conn->commit();
    echo json_encode(["error" => false, "data" => "Access group deleted. Users previously assigned to it now have no access to controlled pages.", "code" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    if (http_response_code() < 400) http_response_code(400);
    echo json_encode(["error" => true, "data" => $e->getMessage(), "message" => $e->getMessage(), "code" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
