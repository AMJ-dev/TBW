<?php
    require_once dirname(__DIR__, 2) . "/include/verify-user.php";

    try {

        $user_id = $my_details->id;

        $stmt = $conn->prepare("
            SELECT
                u.id,
                u.email,
                u.full_name,
                u.phone,
                u.pics,
                u.account_type,
                u.mfa_enabled,
                u.last_login_at,
                u.created_at,
                u.organisation_id,
                u.is_organisation_admin,
                u.is_system_admin,
                u.access_group_id,
                u.access_control_enabled,
                o.organisation_name,
                o.organisation_type,
                om.job_title,
                ag.name AS access_group_name
            FROM users u
            LEFT JOIN organisations o
                ON o.id = u.organisation_id
            LEFT JOIN organisation_members om
                ON om.user_id = u.id
                AND om.membership_status = 'active'
            LEFT JOIN access_groups ag
                ON ag.id = u.access_group_id
            WHERE u.id = :user_id
            LIMIT 1
        ");

        $stmt->execute([
            ":user_id" => $user_id
        ]);

        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$user) {
            echo json_encode([
                "error" => true,
                "data" => "User account could not be found.",
                "code" => []
            ]);
            exit;
        }

        $stmt = $conn->prepare("
            SELECT
                ip_address
            FROM sessions
            WHERE user_id = :user_id
            AND revoked_at IS NULL
            AND mfa_verified = 1
            ORDER BY last_active_at DESC
            LIMIT 1
        ");

        $stmt->execute([
            ":user_id" => $user_id
        ]);

        $last_session = $stmt->fetch(PDO::FETCH_ASSOC);

        echo json_encode([
            "error" => false,
            "data" => "Profile loaded successfully.",
            "code" => [
                "id" => $user["id"],
                "email" => $user["email"],
                "full_name" => $user["full_name"],
                "phone" => $user["phone"],
                "pics" => $user["pics"],
                "account_type" => $user["account_type"],
                "account_status" => $user["account_status"],
                "is_organisation_admin" => (bool)$user["is_organisation_admin"],
                "is_system_admin" => (bool)$user["is_system_admin"],
                "access_group_id" => $user["access_group_id"],
                "access_group_name" => $user["access_group_name"],
                "account_label" => !empty($user["is_system_admin"])
                    ? "Trinu Administrator"
                    : (!empty($user["is_organisation_admin"])
                        ? "Organisation Administrator"
                        : ($user["access_group_name"] ?: ($user["account_type"] === "system" ? "Terminal Staff" : "Organisation User"))),
                "access_control_enabled" => (bool)$user["access_control_enabled"],
                "role_in_org" => $user["job_title"] ?? null,
                "organisation_name" => $user["organisation_name"] ?? null,
                "organisation_type" => $user["organisation_type"] ?? null,
                "mfa_enabled" => (int)$user["mfa_enabled"] === 1,
                "last_login_at" => $user["last_login_at"],
                "last_login_ip" => $last_session["ip_address"] ?? null,
                "created_at" => $user["created_at"],
            ]
        ]);

        exit;

    } catch (Throwable $e) {
        echo json_encode([
            "error" => true,
            "data" => "An error occurred while loading your profile.",
            "code" => []
        ]);
        exit;
    }
