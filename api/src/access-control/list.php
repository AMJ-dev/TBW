<?php
require_once dirname(__DIR__, 2) . "/include/verify-user.php";
require_once dirname(__DIR__, 2) . "/include/access-control.php";

try {
    if (($_SERVER["REQUEST_METHOD"] ?? "GET") !== "GET") throw new RuntimeException("Method not allowed.");
    $scope = ($my_details->account_type ?? "") === "system" ? "system" : "organisation";
    access_control_require_group_page_action($conn, $my_details, "view");
    $organisationId = $scope === "organisation" ? (string)($my_details->organisation_id ?? "") : null;
    $groupQuery = $conn->prepare("SELECT g.id, g.name, g.description, g.scope, g.organisation_id, g.created_at, g.updated_at, COUNT(DISTINCT p.page_key, p.action_key) AS permission_count, COUNT(DISTINCT u.id) AS assigned_users FROM access_groups g LEFT JOIN access_group_permissions p ON p.access_group_id = g.id LEFT JOIN users u ON u.access_group_id = g.id WHERE g.scope = :scope AND (g.organisation_id <=> :organisation_id) GROUP BY g.id ORDER BY g.name");
    $groupQuery->execute([":scope" => $scope, ":organisation_id" => $organisationId]);
    $groups = $groupQuery->fetchAll(PDO::FETCH_ASSOC);
    foreach ($groups as &$group) {
        $permissionQuery = $conn->prepare("SELECT page_key, action_key FROM access_group_permissions WHERE access_group_id = :group_id ORDER BY page_key, action_key");
        $permissionQuery->execute([":group_id" => $group["id"]]);
        $group["permissions"] = $permissionQuery->fetchAll(PDO::FETCH_ASSOC);
        $group["permission_count"] = (int)$group["permission_count"];
        $group["assigned_users"] = (int)$group["assigned_users"];
    }
    unset($group);
    if ($scope === "system") {
        $usersQuery = $conn->query("SELECT u.id, u.full_name, u.email, u.access_group_id, ag.name AS access_group_name, u.is_organisation_admin, u.is_system_admin FROM users u LEFT JOIN access_groups ag ON ag.id = u.access_group_id WHERE u.account_type = 'system' ORDER BY u.full_name");
    } else {
        $usersQuery = $conn->prepare("SELECT u.id, u.full_name, u.email, u.access_group_id, ag.name AS access_group_name, u.is_organisation_admin, u.is_system_admin FROM users u INNER JOIN organisation_members om ON om.user_id = u.id AND om.organisation_id = :organisation_id_member AND om.membership_status != 'revoked' LEFT JOIN access_groups ag ON ag.id = u.access_group_id WHERE u.account_type = 'organisation' AND u.organisation_id = :organisation_id_user ORDER BY u.full_name");
        $usersQuery->execute([":organisation_id_member" => $organisationId, ":organisation_id_user" => $organisationId]);
    }
    $users = $usersQuery->fetchAll(PDO::FETCH_ASSOC);
    $users = array_values(array_filter($users, function ($user) use ($scope) {
        if ((int)$user["is_organisation_admin"] === 1) return false;
        if ($scope === "system" && (int)$user["is_system_admin"] === 1) return false;
        return true;
    }));
    echo json_encode(["error" => false, "data" => "Access control loaded.", "code" => [
        "scope" => $scope,
        "pages" => access_control_catalog($conn, $scope, $organisationId)[$scope],
        "groups" => $groups,
        "users" => $users
    ]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    if (http_response_code() < 400) http_response_code(500);
    echo json_encode(["error" => true, "data" => $e->getMessage(), "message" => $e->getMessage(), "code" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
