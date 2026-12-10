<?php
require_once dirname(__DIR__, 2) . "/include/verify-user.php";
require_once dirname(__DIR__, 2) . "/include/access-control.php";

try {
    if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") throw new RuntimeException("Method not allowed.");
    $body = access_control_json_body();
    $scope = ($my_details->account_type ?? "") === "system" ? "system" : "organisation";
    access_control_require_group_page_action($conn, $my_details, "delete");
    $key = trim((string)($body["key"] ?? ""));
    $confirmName = trim((string)($body["confirm_name"] ?? ""));
    $owner = $scope === "organisation" ? (string)($my_details->organisation_id ?? "") : "";
    $query = $conn->prepare("SELECT name, is_custom FROM access_control_page_catalog WHERE scope = :scope AND scope_owner = :scope_owner AND page_key = :page_key LIMIT 1");
    $query->execute([":scope" => $scope, ":scope_owner" => $owner, ":page_key" => $key]);
    $page = $query->fetch(PDO::FETCH_ASSOC);
    if (!$page || !(int)$page["is_custom"]) throw new RuntimeException("Built-in pages cannot be deleted; edit their permissions instead.");
    if ($confirmName !== $page["name"]) throw new RuntimeException("Type the page name exactly to confirm deletion.");
    $conn->beginTransaction();
    $conn->prepare("DELETE FROM access_group_permissions WHERE page_key = :page_key AND access_group_id IN (SELECT id FROM access_groups WHERE scope = :scope AND (organisation_id <=> :organisation_id))")->execute([":page_key" => $key, ":scope" => $scope, ":organisation_id" => $scope === "organisation" ? $owner : null]);
    $conn->prepare("DELETE FROM access_control_page_catalog WHERE scope = :scope AND scope_owner = :scope_owner AND page_key = :page_key AND is_custom = 1")->execute([":scope" => $scope, ":scope_owner" => $owner, ":page_key" => $key]);
    $conn->commit();
    echo json_encode(["error" => false, "data" => "Page removed from the access-control catalog.", "code" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    if (http_response_code() < 400) http_response_code(400);
    echo json_encode(["error" => true, "data" => $e->getMessage(), "message" => $e->getMessage(), "code" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
