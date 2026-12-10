<?php
    require_once dirname(__DIR__, 2) . "/include/verify-user.php";

    $accountType = trim($_POST["account_type"] ?? "");
    $fullName = trim($_POST["full_name"] ?? "");
    $email = strtolower(trim($_POST["email"] ?? ""));
    $phone = trim($_POST["phone"] ?? "");
    $requestedSystemAdmin = filter_var($_POST["is_system_admin"] ?? false, FILTER_VALIDATE_BOOLEAN);
    $organisationId = trim($_POST["organisation_id"] ?? "");
    $jobTitle = trim($_POST["job_title"] ?? "");

    if (!in_array($accountType, ["system", "organisation"], true)) {
        echo json_encode([
            "error" => true,
            "data" => "Invalid account type",
            "code" => null
        ]);
        exit;
    }

    if ($fullName === "" || $email === "" || $phone === "") {
        echo json_encode([
            "error" => true,
            "data" => "Full name, email and phone are required",
            "code" => null
        ]);
        exit;
    }

    $actorIsSystemAdmin = ($my_details->account_type ?? "") === "system" && (bool)($my_details->is_system_admin ?? false);
    if (($accountType === "system" && !$actorIsSystemAdmin) || ($requestedSystemAdmin && !$actorIsSystemAdmin)) {
        echo json_encode(["error" => true, "data" => "Only a Trinu administrator can invite terminal staff or appoint another administrator.", "code" => null]);
        exit;
    }

    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        echo json_encode([
            "error" => true,
            "data" => "Invalid email address",
            "code" => null
        ]);
        exit;
    }

    if ($accountType === "organisation" && $organisationId === "") {
        echo json_encode([
            "error" => true,
            "data" => "Organisation is required",
            "code" => null
        ]);
        exit;
    }

    try {
        $conn->beginTransaction();

        if ($accountType === "system") {
            $get_org = $conn->prepare("SELECT id FROM organisations WHERE organisation_type = :organisation_type");
            $get_org->execute([":organisation_type" => 'terminal']);
            $terminalOrganisation = $get_org->fetch(PDO::FETCH_ASSOC);
            if (!$terminalOrganisation) throw new RuntimeException("Terminal organisation is not configured.");
            $organisationId = $terminalOrganisation["id"];
        }
        if ($accountType === "organisation") {
            $stmt = $conn->prepare("
                SELECT
                    id,
                    organisation_name,
                    verification_status
                FROM organisations
                WHERE id = :id
                LIMIT 1
            ");

            $stmt->execute([
                ":id" => $organisationId
            ]);

            $organisation = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$organisation) {
                $conn->rollBack();
                echo json_encode([
                    "error" => true,
                    "data" => "Organisation not found",
                    "code" => null
                ]);
                exit;
            }
        }

        $stmt = $conn->prepare("
            SELECT
                id,
                email,
                phone,
                account_status,
                account_type,
                is_organisation_admin,
                organisation_id
            FROM users
            WHERE email = :email
               OR phone = :phone
            LIMIT 2
        ");

        $stmt->execute([
            ":email" => $email,
            ":phone" => $phone
        ]);

        $existingUsers = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $existingUser = null;

        foreach ($existingUsers as $user) {
            if (strcasecmp(trim($user["email"]), $email) === 0) {
                $existingUser = $user;
            }

            if (
                trim((string)$user["phone"]) === $phone &&
                (!$existingUser || (string)$existingUser["id"] !== (string)$user["id"])
            ) {
                $conn->rollBack();
                echo json_encode([
                    "error" => true,
                    "data" => "A user with this phone number already exists",
                    "code" => null
                ]);
                exit;
            }
        }

        if ($existingUser) {
            if ($existingUser["account_type"] === "organisation" && !empty($existingUser["is_organisation_admin"])) {
                $conn->rollBack();
                echo json_encode(["error" => true, "data" => "Organisation administrators cannot be invited as regular users.", "code" => null]);
                exit;
            }
            if ($existingUser["account_status"] === "pending_approval") {
                $stmt = $conn->prepare("
                    SELECT id
                    FROM user_invitations
                    WHERE user_id = :user_id
                    AND accepted_at IS NULL
                    AND revoked_at IS NULL
                    AND expires_at > NOW()
                    ORDER BY created_at DESC
                    LIMIT 1
                ");

                $stmt->execute([
                    ":user_id" => $existingUser["id"]
                ]);

                if ($stmt->fetch(PDO::FETCH_ASSOC)) {
                    $conn->rollBack();
                    echo json_encode([
                        "error" => true,
                        "data" => "An active invitation already exists for this email address",
                        "code" => null
                    ]);
                    exit;
                }
            } else {
                $conn->rollBack();
                echo json_encode([
                    "error" => true,
                    "data" => "A user with this email address already exists",
                    "code" => null
                ]);
                exit;
            }

            $userId = $existingUser["id"];

            $stmt = $conn->prepare("
                UPDATE users
                SET
                    full_name = :full_name,
                    phone = :phone,
                    account_type = :account_type,
                    organisation_id = :organisation_id,
                    is_system_admin = :is_system_admin,
                    access_control_enabled = 1,
                    account_status = 'pending_approval',
                    updated_at = NOW()
                WHERE id = :id
            ");

            $stmt->execute([
                ":full_name" => $fullName,
                ":phone" => $phone,
                ":account_type" => $accountType,
                ":organisation_id" => $organisationId,
                ":is_system_admin" => $accountType === "system" && $requestedSystemAdmin ? 1 : 0,
                ":id" => $userId
            ]);
        } else {
            $userId = generateId();

            $stmt = $conn->prepare("
                INSERT INTO users (
                    id,
                    organisation_id,
                    account_type,
                    is_system_admin,
                    is_organisation_admin,
                    access_control_enabled,
                    full_name,
                    email,
                    phone,
                    password_hash,
                    account_status,
                    created_at,
                    updated_at
                ) VALUES (
                    :id,
                    :organisation_id,
                    :account_type,
                    :is_system_admin,
                    0,
                    1,
                    :full_name,
                    :email,
                    :phone,
                    '',
                    'pending_approval',
                    NOW(),
                    NOW()
                )
            ");

            $stmt->execute([
                ":id" => $userId,
                ":organisation_id" => $organisationId,
                ":account_type" => $accountType,
                ":is_system_admin" => $accountType === "system" && $requestedSystemAdmin ? 1 : 0,
                ":full_name" => $fullName,
                ":email" => $email,
                ":phone" => $phone
            ]);
        }

        if ($accountType === "organisation") {
            $stmt = $conn->prepare("
                SELECT id
                FROM organisation_members
                WHERE organisation_id = :organisation_id
                AND user_id = :user_id
                LIMIT 1
            ");

            $stmt->execute([
                ":organisation_id" => $organisationId,
                ":user_id" => $userId
            ]);

            $member = $stmt->fetch(PDO::FETCH_ASSOC);

            if ($member) {
                $stmt = $conn->prepare("
                    UPDATE organisation_members
                    SET
                        job_title = :job_title,
                        membership_status = 'pending',
                        invited_by = :invited_by,
                        joined_at = NULL
                    WHERE id = :id
                ");

                $stmt->execute([
                    ":job_title" => $jobTitle !== "" ? $jobTitle : null,
                    ":invited_by" => $my_details->id,
                    ":id" => $member["id"]
                ]);
            } else {
                $stmt = $conn->prepare("
                    INSERT INTO organisation_members (
                        id,
                        organisation_id,
                        user_id,
                        job_title,
                        membership_status,
                        invited_by
                    ) VALUES (
                        :id,
                        :organisation_id,
                        :user_id,
                        :job_title,
                        'pending',
                        :invited_by
                    )
                ");

                $stmt->execute([
                    ":id" => generateId(),
                    ":organisation_id" => $organisationId,
                    ":user_id" => $userId,
                    ":job_title" => $jobTitle !== "" ? $jobTitle : null,
                    ":invited_by" => $my_details->id
                ]);
            }
        }

        $token = generateId();
        $tokenHash = hash("sha256", $token);
        $invitationId = generateId();
        $expiresAt = date("Y-m-d H:i:s", time() + 72 * 60 * 60);

        $stmt = $conn->prepare("
            UPDATE user_invitations
            SET revoked_at = NOW()
            WHERE user_id = :user_id
            AND accepted_at IS NULL
            AND revoked_at IS NULL
        ");

        $stmt->execute([
            ":user_id" => $userId
        ]);

        $stmt = $conn->prepare("
            INSERT INTO user_invitations (
                id,
                user_id,
                token_hash,
                expires_at,
                invited_by
            ) VALUES (
                :id,
                :user_id,
                :token_hash,
                :expires_at,
                :invited_by
            )
        ");

        $stmt->execute([
            ":id" => $invitationId,
            ":user_id" => $userId,
            ":token_hash" => $tokenHash,
            ":expires_at" => $expiresAt,
            ":invited_by" => $my_details->id
        ]);

        $baseURL = rtrim($baseURL, "/") . "/";
        $invitationURL = $baseURL . "invitation/" . $token;

        $subject = "You have been invited to TRINŪ";

        $message = "
            <div style='display:inline-block;background-color:#FFF0E5;color:#D95700;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;padding:7px 12px;border-radius:20px;margin-bottom:20px;'>
                Account invitation
            </div>

            <h1 style='margin:0 0 14px;font-size:25px;line-height:1.3;font-weight:800;color:#2B2A28;'>
                You're invited to join TRINŪ
            </h1>

            <p style='margin:0 0 16px;font-size:15px;line-height:1.7;color:#2B2A28;'>
                Hello " . htmlspecialchars($fullName, ENT_QUOTES, "UTF-8") . ",
            </p>

            <p style='margin:0 0 24px;font-size:14px;line-height:1.8;color:#6B6357;'>
                You have been invited to join the TRINŪ Bonded Terminal Digital Platform. Your account has been prepared and is ready for activation.
            </p>

            <table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='margin-bottom:26px;'>
                <tr>
                    <td bgcolor='#FAF0E3' style='background-color:#FAF0E3;border:1px solid #E8D9C2;border-radius:12px;padding:20px;'>
                        <div style='font-size:10px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#8C7C69;margin-bottom:8px;'>
                            Account type
                        </div>
                        <div style='font-size:17px;font-weight:700;color:#2B2A28;'>
                            " . ($accountType === "system" ? "Terminal staff" : "Organisation user") . "
                        </div>
                    </td>
                </tr>
            </table>

            <p style='margin:0 0 24px;font-size:14px;line-height:1.8;color:#6B6357;'>
                Accept your invitation to complete your account setup and get started.
            </p>

            <table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0'>
                <tr>
                    <td align='center' style='padding:4px 0 28px;'>
                        <a href='" . htmlspecialchars($invitationURL, ENT_QUOTES, "UTF-8") . "' style='display:inline-block;background-color:#FF6600;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:700;padding:16px 34px;border-radius:8px;letter-spacing:0.3px;'>
                            Accept Invitation
                        </a>
                    </td>
                </tr>
            </table>

            <div style='padding:16px;background-color:#FFF4E9;border-left:3px solid #FF6600;border-radius:4px;'>
                <p style='margin:0;font-size:13px;line-height:1.7;color:#765C45;'>
                    <strong style='color:#2B2A28;'>Invitation expiry:</strong>
                    This invitation link expires in <strong>72 hours</strong>. Please accept it before it expires.
                </p>
            </div>

            <p style='margin:24px 0 0;font-size:13px;line-height:1.7;color:#6B6357;'>
                If you were not expecting this invitation, you can safely ignore this email.
            </p>
        ";

        $sent = send_email($email, $fullName, $subject, $message);

        if (!$sent) {
            $conn->rollBack();
            echo json_encode([
                "error" => true,
                "data" => "Unable to send invitation email. Please try again.",
                "code" => null
            ]);
            exit;
        }

        $conn->commit();

        echo json_encode([
            "error" => false,
            "data" => "Invitation sent successfully",
            "code" => [
                "id" => $userId,
                "email" => $email,
                "expires_at" => $expiresAt,
                "invitation_url" => $invitationURL
            ]
        ]);

    } catch (Throwable $e) {
        if ($conn->inTransaction()) {
            $conn->rollBack();
        }

        echo json_encode([
            "error" => true,
            "data" => $e->getMessage(),
            "code" => null
        ]);
    }
?>
