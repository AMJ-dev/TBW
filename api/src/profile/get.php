<?php

    require_once dirname(__DIR__, 2)."/include/check-user.php";

    $organisation = null;
    if ($my_details->account_type !== "system") {
        $stmt = $conn->prepare("
            SELECT id, organisation_name, organisation_type, verification_status,
                   rejection_reason, verified_by, verified_at
            FROM organisations
            WHERE id = :organisation_id
            LIMIT 1
        ");
        $stmt->execute([":organisation_id" => $my_details->organisation_id]);
        $organisation = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$organisation) {
            echo json_encode(["error" => true, "data" => "Your organisation could not be found.", "code" => []]);
            exit;
        }
        $memberQuery = $conn->prepare("SELECT 1 FROM organisation_members WHERE user_id = :user_id AND membership_status != 'revoked' LIMIT 1");
        $memberQuery->execute([":user_id" => $my_details->id]);
        if (!$memberQuery->fetchColumn()) {
            echo json_encode(["error" => true, "data" => "Your account does not have an active organisation membership.", "code" => []]);
            exit;
        }
    }

    $permissions = [];

    if (!empty($my_details->access_control_enabled)) {
        $accessQuery = $conn->prepare("SELECT p.page_key, p.action_key FROM access_group_permissions p INNER JOIN access_groups g ON g.id = p.access_group_id INNER JOIN users u ON u.access_group_id = g.id WHERE u.id = :user_id AND g.scope = :scope AND (g.organisation_id <=> :organisation_id) ORDER BY p.page_key, p.action_key");
        $scope = $my_details->account_type === "system" ? "system" : "organisation";
        $accessQuery->execute([
            ":user_id" => $my_details->id,
            ":scope" => $scope,
            ":organisation_id" => $scope === "organisation" ? ($my_details->organisation_id ?? null) : null
        ]);
        $permissions = [];
        foreach ($accessQuery->fetchAll(PDO::FETCH_ASSOC) as $accessPermission) {
            $permissions[] = "acl:" . $accessPermission["page_key"] . ":" . $accessPermission["action_key"];
        }
    }

    if ($my_details->account_type === "organisation" && $organisation && $organisation["verification_status"] === "rejected") $route = "/organisation/review";
    else if($my_details->account_type === "system") $route = "/admin";
    else $route = "/portal";

    $scope = $my_details->account_type === "system" ? "system" : "organisation";
    $accessPages = access_control_catalog($conn, $scope, $scope === "organisation" ? ($my_details->organisation_id ?? "") : null)[$scope];
    $accessGroupName = null;
    if (!empty($my_details->access_group_id)) {
        $groupQuery = $conn->prepare("SELECT name FROM access_groups WHERE id = :group_id LIMIT 1");
        $groupQuery->execute([":group_id" => $my_details->access_group_id]);
        $accessGroupName = $groupQuery->fetchColumn() ?: null;
    }
    $isSystemAdmin = !empty($my_details->is_system_admin);
    $isOrganisationAdmin = !empty($my_details->is_organisation_admin);
    $accountLabel = $isSystemAdmin
        ? "Trinu Administrator"
        : ($isOrganisationAdmin
            ? "Organisation Administrator"
            : ($accessGroupName ?: ($my_details->account_type === "system" ? "Terminal Staff" : "Organisation User")));

    echo json_encode([
        "error" => false,
        "data" => [
            "email" => $my_details->email,
            "expires_in" => 2592000,
            "user" => [
                "id" => $my_details->id,
                "email" => $my_details->email,
                "full_name" => $my_details->full_name,
                "phone" => $my_details->phone,
                "pics" => $my_details->pics,
                "account_type" => $my_details->account_type,
                "account_status" => $my_details->account_status,
                "is_organisation_admin" => $isOrganisationAdmin,
                "is_system_admin" => $isSystemAdmin,
                "access_group_id" => $my_details->access_group_id ?? null,
                "access_group_name" => $accessGroupName,
                "account_label" => $accountLabel,
                "access_control_enabled" => (bool)($my_details->access_control_enabled ?? false),
                "access_pages" => $accessPages
            ],
            "organisation" => $organisation,
            "route" => $route,
            "permissions" => $permissions
        ]
    ]);
