<?php
require_once dirname(__DIR__, 2) . "/include/verify-user.php";
require_once dirname(__DIR__, 2) . "/include/access-control.php";

try {
    if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") throw new RuntimeException("Method not allowed.");
    $body = access_control_json_body();
    $scope = ($my_details->account_type ?? "") === "system" ? "system" : "organisation";
    access_control_require_group_page_action($conn, $my_details, "edit");

    $key = strtolower(trim((string)($body["key"] ?? "")));
    $name = trim((string)($body["name"] ?? ""));
    $routePath = trim((string)($body["path"] ?? ""));
    $apiPath = trim((string)($body["api_path"] ?? ""), "/ ");
    $actions = $body["actions"] ?? [];
    if (!preg_match('/^[a-z][a-z0-9_.-]{2,99}$/', $key)) throw new RuntimeException("Use a stable page key such as operations.gate_in.");
    if ($name === "" || mb_strlen($name) > 120) throw new RuntimeException("Enter a page name up to 120 characters.");
    if (!preg_match('#^/[a-zA-Z0-9/_:.-]+$#', $routePath) || str_contains($routePath, "..")) throw new RuntimeException("Enter a valid application route path.");
    if ($apiPath !== "" && (!preg_match('#^[a-zA-Z0-9/_-]+$#', $apiPath) || str_contains($apiPath, ".."))) throw new RuntimeException("Enter a valid API path prefix, without /api/.");
    if (!is_array($actions)) throw new RuntimeException("Add at least one action to this page.");
    $cleanActions = [];
    foreach ($actions as $action) {
        $action = strtolower(trim((string)$action));
        if (preg_match('/^[a-z][a-z0-9_-]{0,49}$/', $action)) $cleanActions[$action] = $action;
    }
    $cleanActions = array_values($cleanActions);
    if (!in_array("view", $cleanActions, true)) throw new RuntimeException("Every page must include the view action.");
    $owner = $scope === "organisation" ? (string)($my_details->organisation_id ?? "") : "";
    $baseCatalog = access_control_catalog();
    $isBuiltIn = false;
    foreach ($baseCatalog[$scope] as $page) if ($page["key"] === $key) { $isBuiltIn = true; break; }
    if ($apiPath === "" && !$isBuiltIn) throw new RuntimeException("Enter the API path prefix so server requests can be protected too.");
    $existing = $conn->prepare("SELECT id, is_custom FROM access_control_page_catalog WHERE scope = :scope AND scope_owner = :scope_owner AND page_key = :page_key LIMIT 1");
    $existing->execute([":scope" => $scope, ":scope_owner" => $owner, ":page_key" => $key]);
    $row = $existing->fetch(PDO::FETCH_ASSOC);
    $custom = $isBuiltIn ? 0 : 1;
    $conn->beginTransaction();
    if ($row) {
        $update = $conn->prepare("UPDATE access_control_page_catalog SET name = :name, route_path = :route_path, api_path = :api_path, actions_json = :actions_json, is_custom = :is_custom, updated_by = :updated_by WHERE id = :id");
        $update->execute([":name" => $name, ":route_path" => $routePath, ":api_path" => $apiPath, ":actions_json" => json_encode($cleanActions), ":is_custom" => $custom, ":updated_by" => $my_details->id, ":id" => $row["id"]]);
    } else {
        $insert = $conn->prepare("INSERT INTO access_control_page_catalog (id, scope, scope_owner, page_key, name, route_path, api_path, actions_json, is_custom, created_by, updated_by) VALUES (:id, :scope, :scope_owner, :page_key, :name, :route_path, :api_path, :actions_json, :is_custom, :created_by, :updated_by)");
        $insert->execute([":id" => generateId(), ":scope" => $scope, ":scope_owner" => $owner, ":page_key" => $key, ":name" => $name, ":route_path" => $routePath, ":api_path" => $apiPath, ":actions_json" => json_encode($cleanActions), ":is_custom" => $custom, ":created_by" => $my_details->id, ":updated_by" => $my_details->id]);
    }
    $actionSlots = implode(",", array_fill(0, count($cleanActions), "?"));
    $removePermissions = $conn->prepare("DELETE FROM access_group_permissions WHERE page_key = ? AND action_key NOT IN ($actionSlots) AND access_group_id IN (SELECT id FROM access_groups WHERE scope = ? AND (organisation_id <=> ?))");
    $removePermissions->execute(array_merge([$key], $cleanActions, [$scope, $scope === "organisation" ? $owner : null]));
    $conn->commit();
    echo json_encode(["error" => false, "data" => "Page access catalog saved.", "code" => ["key" => $key]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    if (http_response_code() < 400) http_response_code(400);
    echo json_encode(["error" => true, "data" => $e->getMessage(), "message" => $e->getMessage(), "code" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
