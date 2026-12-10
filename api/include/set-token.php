<?php 
    use Firebase\JWT\JWT;
    require_once __DIR__ . '/access-control.php';

    $jwt_payload = ["id" => $user_id, "session_id" => $session_id];

    $token = JWT::encode($jwt_payload, $privateKey, "RS256");

    require_once __DIR__ . '/set-cookie.php';

    $accessControlEnabled = !empty($user["access_control_enabled"]);
    if ($accessControlEnabled) {
        $scope = ($user["account_type"] ?? "") === "system" ? "system" : "organisation";
        $accessQuery = $conn->prepare("SELECT p.page_key, p.action_key FROM access_group_permissions p INNER JOIN access_groups g ON g.id = p.access_group_id INNER JOIN users u ON u.access_group_id = g.id WHERE u.id = :user_id AND g.scope = :scope AND (g.organisation_id <=> :organisation_id) ORDER BY p.page_key, p.action_key");
        $accessQuery->execute([
            ":user_id" => $user["id"],
            ":scope" => $scope,
            ":organisation_id" => $scope === "organisation" ? ($user["organisation_id"] ?? null) : null
        ]);
        $permissions = [];
        foreach ($accessQuery->fetchAll(PDO::FETCH_ASSOC) as $permission) {
            $permissions[] = "acl:" . $permission["page_key"] . ":" . $permission["action_key"];
        }
    }

    $accessGroupName = $user["access_group_name"] ?? null;
    if ($accessGroupName === null && !empty($user["access_group_id"])) {
        $groupQuery = $conn->prepare("SELECT name FROM access_groups WHERE id = :group_id LIMIT 1");
        $groupQuery->execute([":group_id" => $user["access_group_id"]]);
        $accessGroupName = $groupQuery->fetchColumn() ?: null;
    }
    $isSystemAdmin = !empty($user["is_system_admin"]);
    $isOrganisationAdmin = !empty($user["is_organisation_admin"]);
    $accountLabel = $isSystemAdmin
        ? "Trinu Administrator"
        : ($isOrganisationAdmin
            ? "Organisation Administrator"
            : ($accessGroupName ?: (($user["account_type"] ?? "") === "system" ? "Terminal Staff" : "Organisation User")));
    
    $accessScope = ($user["account_type"] ?? "") === "system" ? "system" : "organisation";
    $accessPages = access_control_catalog($conn, $accessScope, $accessScope === "organisation" ? ($user["organisation_id"] ?? null) : null)[$accessScope];

    echo json_encode([
        "error" => false,
        "data" => "Login successful.",
        "code" => [
            "email" => $user["email"],
            "expires_in" => 2592000,
            "user" => [
                "id" => $user["id"],
                "email" => $user["email"],
                "full_name" => $user["full_name"],
                "phone" => $user["phone"],
                "account_type" => $user["account_type"],
                "account_status" => $user["account_status"],
                "is_organisation_admin" => $isOrganisationAdmin,
                "is_system_admin" => $isSystemAdmin,
                "access_group_id" => $user["access_group_id"] ?? null,
                "access_group_name" => $accessGroupName,
                "account_label" => $accountLabel,
                "access_control_enabled" => $accessControlEnabled,
                "access_pages" => $accessPages,
            ],
            "route" => $route,
            "permissions" => $permissions
        ]
    ]);

    exit;
