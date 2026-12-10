<?php
require_once dirname(__DIR__, 2) . "/include/verify-user.php";
require_once dirname(__DIR__, 2) . "/include/access-control.php";

try {
    if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") throw new RuntimeException("Method not allowed.");
    $body = access_control_json_body();
    $scope = ($my_details->account_type ?? "") === "system" ? "system" : "organisation";
    access_control_require_group_page_action($conn, $my_details, "assign");
    $userId = trim((string)($body["user_id"] ?? ""));
    $groupId = trim((string)($body["access_group_id"] ?? ""));
    if ($userId === "") throw new RuntimeException("Choose a user first.");
    $organisationId = $scope === "organisation" ? (string)($my_details->organisation_id ?? "") : null;
    $conn->beginTransaction();
    $userQuery = $scope === "system"
        ? $conn->prepare("SELECT id, is_organisation_admin, is_system_admin FROM users WHERE id = :id AND account_type = 'system' FOR UPDATE")
        : $conn->prepare("SELECT u.id, u.is_organisation_admin, u.is_system_admin FROM users u INNER JOIN organisation_members om ON om.user_id = u.id AND om.organisation_id = :organisation_id_member AND om.membership_status != 'revoked' WHERE u.id = :id AND u.account_type = 'organisation' AND u.organisation_id = :organisation_id_user FOR UPDATE");
    $userQuery->execute($scope === "system" ? [":id" => $userId] : [":id" => $userId, ":organisation_id_member" => $organisationId, ":organisation_id_user" => $organisationId]);
    $target = $userQuery->fetch(PDO::FETCH_ASSOC);
    if (!$target || (int)$target["is_organisation_admin"] === 1 || ($scope === "system" && (int)$target["is_system_admin"] === 1)) throw new RuntimeException("Administrators cannot be assigned to access groups.");
    if ($groupId !== "") {
        $groupQuery = $conn->prepare("SELECT id FROM access_groups WHERE id = :id AND scope = :scope AND (organisation_id <=> :organisation_id) LIMIT 1");
        $groupQuery->execute([":id" => $groupId, ":scope" => $scope, ":organisation_id" => $organisationId]);
        if (!$groupQuery->fetchColumn()) throw new RuntimeException("Choose an access group belonging to this account.");
    }
    $update = $conn->prepare("UPDATE users SET access_group_id = :group_id, access_control_enabled = 1 WHERE id = :user_id");
    $update->execute([":group_id" => $groupId !== "" ? $groupId : null, ":user_id" => $userId]);
    $conn->commit();
    echo json_encode(["error" => false, "data" => $groupId !== "" ? "Access group assigned." : "Access group removed. This user's controlled page access is now blocked until an access group is assigned.", "code" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    if ($conn->inTransaction()) $conn->rollBack();
    if (http_response_code() < 400) http_response_code(400);
    echo json_encode(["error" => true, "data" => $e->getMessage(), "message" => $e->getMessage(), "code" => null], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
