<?php
require_once dirname(__DIR__, 2) . "/include/verify-user.php";
require_once dirname(__DIR__, 2) . "/include/access-control.php";

try {
    if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") throw new RuntimeException("Method not allowed.");
    $body = access_control_json_body();
    $scope = ($my_details->account_type ?? "") === "system" ? "system" : "organisation";
    $name = trim((string)($body["name"] ?? ""));
    $description = trim((string)($body["description"] ?? ""));
    $groupId = trim((string)($body["id"] ?? ""));
    access_control_require_group_page_action($conn, $my_details, $groupId === "" ? "add" : "edit");
    $permissions = $body["permissions"] ?? [];
    if ($name === "" || mb_strlen($name) > 100) throw new RuntimeException("Enter an access group name up to 100 characters.");
    if (mb_strlen($description) > 500) throw new RuntimeException("Keep the access group description under 500 characters.");
    if (!is_array($permissions)) throw new RuntimeException("Choose at least one valid page permission.");
    $organisationId = $scope === "organisation" ? (string)($my_details->organisation_id ?? "") : null;
    $validPages = array_column(access_control_catalog($conn, $scope, $organisationId)[$scope], null, "key");
    $cleanPermissions = [];
    foreach ($permissions as $permission) {
        if (!is_array($permission)) continue;
        $page = (string)($permission["page_key"] ?? "");
        $action = (string)($permission["action_key"] ?? "");
        if (isset($validPages[$page]) && in_array($action, $validPages[$page]["actions"], true)) $cleanPermissions[$page . ":" . $action] = [$page, $action];
    }
    if (!$cleanPermissions) throw new RuntimeException("Select at least one page permission.");
    $byPage = [];
    foreach ($cleanPermissions as [$page, $action]) $byPage[$page][$action] = true;
    foreach ($byPage as $page => $actions) {
        if (count(array_diff(array_keys($actions), ["view"])) > 0 && empty($actions["view"])) throw new RuntimeException("Select view access before assigning actions on each page.");
    }
    $conn->beginTransaction();
    $duplicate = $conn->prepare("SELECT id FROM access_groups WHERE scope = :scope AND (organisation_id <=> :organisation_id) AND LOWER(name) = LOWER(:name) AND (:exclude_check = '' OR id <> :exclude_id) LIMIT 1");
    $duplicate->execute([":scope" => $scope, ":organisation_id" => $organisationId, ":name" => $name, ":exclude_check" => $groupId, ":exclude_id" => $groupId]);
    if ($duplicate->fetchColumn()) throw new RuntimeException("An access group with that name already exists.");
    if ($groupId !== "") {
        $check = $conn->prepare("SELECT id FROM access_groups WHERE id = :id AND scope = :scope AND (organisation_id <=> :organisation_id) FOR UPDATE");
        $check->execute([":id" => $groupId, ":scope" => $scope, ":organisation_id" => $organisationId]);
        if (!$check->fetchColumn()) throw new RuntimeException("Access group was not found.");
        $update = $conn->prepare("UPDATE access_groups SET name = :name, description = :description WHERE id = :id");
        $update->execute([":name" => $name, ":description" => $description, ":id" => $groupId]);
        $conn->prepare("DELETE FROM access_group_permissions WHERE access_group_id = :id")->execute([":id" => $groupId]);
    } else {
        $groupId = generateId();
        $insert = $conn->prepare("INSERT INTO access_groups (id, scope, organisation_id, name, description, created_by) VALUES (:id, :scope, :organisation_id, :name, :description, :created_by)");
        $insert->execute([":id" => $groupId, ":scope" => $scope, ":organisation_id" => $organisationId, ":name" => $name, ":description" => $description, ":created_by" => $my_details->id]);
    }
    $permissionInsert = $conn->prepare("INSERT INTO access_group_permissions (access_group_id, page_key, action_key) VALUES (:group_id, :page_key, :action_key)");
    foreach ($cleanPermissions as [$page, $action]) $permissionInsert->execute([":group_id" => $groupId, ":page_key" => $page, ":action_key" => $action]);
    $conn->commit();
    echo json_encode(["error" => false, "data" => "Access group saved.", "code" => ["id" => $groupId]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    if (http_response_code() < 400) http_response_code(400);
    $message = str_contains(strtolower($e->getMessage()), "duplicate") ? "An access group with that name already exists." : $e->getMessage();
    echo json_encode(["error" => true, "data" => $message, "message" => $message, "code" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
