<?php

if (!function_exists("access_control_catalog")) {
    function access_control_catalog(?PDO $conn = null, ?string $scopeFilter = null, ?string $organisationId = null): array {
        $system = [
            ["key" => "admin.overview", "name" => "Administration overview", "path" => "/admin"],
            ["key" => "admin.organisations", "name" => "Organisations", "path" => "/admin/organisations"],
            ["key" => "admin.users", "name" => "System users", "path" => "/admin/users"],
            ["key" => "admin.enquiries", "name" => "Public enquiries", "path" => "/admin/enquiries"],
            ["key" => "admin.access_control", "name" => "Access control", "path" => "/admin/access-control"],
            ["key" => "account.profile", "name" => "Personal profile", "path" => "/my-profile"],
            ["key" => "account.sessions", "name" => "Session management", "path" => "/session-management"],
            ["key" => "account.security", "name" => "Password and security", "path" => "/change-password"],
            ["key" => "admin.audit", "name" => "Audit log", "path" => "/admin/audit"],
            ["key" => "operations.dashboard", "name" => "Operations dashboard", "path" => "/operations/dashboard"],
            ["key" => "operations.manifest_intake", "name" => "Manifest intake", "path" => "/operations/manifest"],
            ["key" => "operations.manifest_review", "name" => "Manifest review", "path" => "/operations/manifests/review"],
            ["key" => "operations.shipment_review", "name" => "Declaration review", "path" => "/operations/shipments/review"],
            ["key" => "operations.receiving", "name" => "Receiving", "path" => "/operations/receiving"],
            ["key" => "operations.inventory", "name" => "Inventory", "path" => "/operations/inventory"],
            ["key" => "operations.yard", "name" => "Yard", "path" => "/operations/yard"],
            ["key" => "operations.warehouse", "name" => "Warehouse", "path" => "/operations/warehouse"],
            ["key" => "operations.documentation", "name" => "Documentation", "path" => "/operations/documentation"],
            ["key" => "operations.examinations", "name" => "Examination", "path" => "/operations/examinations"],
            ["key" => "operations.holds", "name" => "Holds and exceptions", "path" => "/operations/holds"],
            ["key" => "operations.overstay", "name" => "Overstay", "path" => "/operations/overstay"],
            ["key" => "gate.dashboard", "name" => "Gate dashboard", "path" => "/gate/dashboard"],
            ["key" => "gate.appointments", "name" => "Gate appointments", "path" => "/gate/appointments"],
            ["key" => "gate.in", "name" => "Gate-in", "path" => "/gate/in"],
            ["key" => "gate.out", "name" => "Gate-out", "path" => "/gate/out"],
            ["key" => "finance.dashboard", "name" => "Finance dashboard", "path" => "/finance/dashboard"],
            ["key" => "finance.invoices", "name" => "Invoice ledger", "path" => "/finance/invoices"],
            ["key" => "finance.payments", "name" => "Payments and receipts", "path" => "/finance/payments"],
            ["key" => "finance.credit", "name" => "Credit management", "path" => "/finance/credit"],
            ["key" => "finance.credit_tiers", "name" => "Credit tiers", "path" => "/finance/credit-tiers"],
            ["key" => "finance.collections", "name" => "Collections", "path" => "/finance/collections"],
            ["key" => "finance.approvals", "name" => "Approvals", "path" => "/finance/approvals"],
            ["key" => "finance.tax", "name" => "Tax rules", "path" => "/finance/tax"],
            ["key" => "finance.reconciliation", "name" => "Reconciliation", "path" => "/finance/reconciliation"],
            ["key" => "reports.operations", "name" => "Operations report", "path" => "/reports/operations"],
            ["key" => "reports.financial", "name" => "Financial report", "path" => "/reports/financial"],
            ["key" => "reports.compliance", "name" => "Compliance report", "path" => "/reports/compliance"],
        ];
        $configurationPages = [
            ["key" => "admin.configuration.organisation", "name" => "Organisation settings", "path" => "/admin/configuration/organisation", "api_path" => "admin/config/organisation"],
            ["key" => "admin.configuration.terminal", "name" => "Terminal settings", "path" => "/admin/configuration/terminal", "api_path" => "admin/config/terminal"],
            ["key" => "admin.configuration.cargo", "name" => "Cargo and lifecycle", "path" => "/admin/configuration/cargo", "api_path" => "admin/config/cargo"],
            ["key" => "admin.configuration.documents", "name" => "Document rules", "path" => "/admin/configuration/documents", "api_path" => "admin/config/documents"],
            ["key" => "admin.configuration.gate", "name" => "Gate and booking", "path" => "/admin/configuration/gate", "api_path" => "admin/config/gate"],
            ["key" => "admin.configuration.gate_lanes", "name" => "Gate lanes", "path" => "/admin/configuration/gate-lanes", "api_path" => "admin/config/gate-lanes"],
            ["key" => "admin.configuration.locations", "name" => "Terminal locations", "path" => "/admin/configuration/locations", "api_path" => "admin/config/locations"],
            ["key" => "admin.configuration.integrations", "name" => "Integrations", "path" => "/admin/configuration/integrations", "api_path" => "admin/config/integrations"],
            ["key" => "admin.configuration.maintenance", "name" => "Maintenance", "path" => "/admin/configuration/maintenance", "api_path" => "admin/config/maintenance"],
            ["key" => "admin.configuration.notifications", "name" => "Notifications", "path" => "/admin/configuration/notifications", "api_path" => "admin/config/notifications"],
            ["key" => "admin.configuration.security", "name" => "Security", "path" => "/admin/configuration/security", "api_path" => "admin/config/security"],
            ["key" => "admin.configuration.storage", "name" => "Storage", "path" => "/admin/configuration/storage", "api_path" => "admin/config/storage"],
            ["key" => "admin.configuration.financial", "name" => "Financial rules", "path" => "/admin/configuration/financial", "api_path" => "admin/config/financial"],
            ["key" => "admin.configuration.customs_tariffs", "name" => "Customs tariffs", "path" => "/admin/configuration/customs-tariffs", "api_path" => "admin/config/customs-tariffs"],
            ["key" => "admin.configuration.equipment", "name" => "Equipment", "path" => "/admin/configuration/equipment", "api_path" => "admin/config/equipment"],
        ];
        $system = array_merge($system, $configurationPages);
        $organisation = [
            ["key" => "portal.dashboard", "name" => "Organisation dashboard", "path" => "/portal/dashboard"],
            ["key" => "portal.shipments", "name" => "Shipments", "path" => "/portal/shipments"],
            ["key" => "portal.direct_intake", "name" => "Direct intake requests", "path" => "/portal/direct-intake"],
            ["key" => "portal.documents", "name" => "Documents", "path" => "/portal/documents"],
            ["key" => "portal.appointments", "name" => "Appointments", "path" => "/portal/appointments"],
            ["key" => "portal.passes", "name" => "Gate passes", "path" => "/portal/passes"],
            ["key" => "portal.vehicles", "name" => "Vehicles", "path" => "/portal/vehicles"],
            ["key" => "portal.drivers", "name" => "Drivers", "path" => "/portal/drivers"],
            ["key" => "portal.driver_assignments", "name" => "Driver assignments", "path" => "/portal/drivers/assignments"],
            ["key" => "portal.invoices", "name" => "Invoices", "path" => "/portal/invoices"],
            ["key" => "portal.payments", "name" => "Payments", "path" => "/portal/payments"],
            ["key" => "portal.statement", "name" => "Statement of account", "path" => "/portal/statement"],
            ["key" => "portal.credit", "name" => "Credit management", "path" => "/portal/credit"],
            ["key" => "portal.users", "name" => "Organisation users", "path" => "/portal/users"],
            ["key" => "portal.access_control", "name" => "Access control", "path" => "/portal/access-control"],
            ["key" => "account.profile", "name" => "Personal profile", "path" => "/my-profile"],
            ["key" => "account.sessions", "name" => "Session management", "path" => "/session-management"],
            ["key" => "account.security", "name" => "Password and security", "path" => "/change-password"],
        ];
        $pageActions = [
            "admin.overview" => ["view"], "admin.organisations" => ["view", "add", "approve", "reject", "export"],
            "admin.users" => ["view", "manage", "add", "export"], "admin.enquiries" => ["view", "edit"],
            "admin.access_control" => ["view", "add", "edit", "delete", "assign"],
            "admin.audit" => ["view", "export"],
            "account.profile" => ["view", "edit"], "account.sessions" => ["view", "edit", "delete"], "account.security" => ["view", "edit"],
            "operations.dashboard" => ["view", "export"], "operations.manifest_intake" => ["view", "export", "new_intake"],
            "operations.manifest_review" => ["view", "edit", "export"], "operations.shipment_review" => ["view", "edit"],
            "operations.receiving" => ["view", "new_receiving", "export"], "operations.inventory" => ["view", "add", "export"],
            "operations.yard" => ["view", "new_placement", "export"], "operations.warehouse" => ["view", "new_placement", "export"],
            "operations.documentation" => ["view", "edit", "delete", "export"], "operations.examinations" => ["view", "add", "edit", "delete"],
            "operations.holds" => ["view", "add", "edit", "export"], "operations.overstay" => ["view", "export"],
            "gate.dashboard" => ["view", "export"], "gate.appointments" => ["view"],
            "gate.in" => ["view", "edit"], "gate.out" => ["view", "edit"],
            "finance.dashboard" => ["view"], "finance.invoices" => ["view", "add", "export"],
            "finance.payments" => ["view", "add", "edit", "export"], "finance.credit" => ["view", "export"],
            "finance.credit_tiers" => ["view", "add", "edit"], "finance.collections" => ["view", "export"],
            "finance.approvals" => ["view", "edit", "export"], "finance.tax" => ["view", "edit"], "finance.reconciliation" => ["view", "edit", "export"],
            "reports.operations" => ["view", "export"], "reports.financial" => ["view", "export"], "reports.compliance" => ["view", "export"],
        ];
        $configurationActions = [
            "admin.configuration.organisation" => ["view", "add", "edit", "delete"],
            "admin.configuration.terminal" => ["view", "edit", "delete"],
            "admin.configuration.cargo" => ["view", "add", "edit"],
            "admin.configuration.documents" => ["view", "add", "edit", "delete"],
            "admin.configuration.gate" => ["view", "add", "edit", "delete"],
            "admin.configuration.gate_lanes" => ["view", "add", "edit"],
            "admin.configuration.locations" => ["view", "add", "edit"],
            "admin.configuration.integrations" => ["view", "add", "edit", "delete"],
            "admin.configuration.maintenance" => ["view", "add", "edit", "delete"],
            "admin.configuration.notifications" => ["view", "add", "edit"],
            "admin.configuration.security" => ["view", "edit"],
            "admin.configuration.storage" => ["view", "add", "edit", "delete"],
            "admin.configuration.financial" => ["view", "edit"],
            "admin.configuration.customs_tariffs" => ["view", "add", "edit"],
            "admin.configuration.equipment" => ["view", "add", "edit"],
        ];
        foreach ($configurationPages as $configPage) $pageActions[$configPage["key"]] = $configurationActions[$configPage["key"]] ?? ["view"];
        foreach ($system as &$page) { $page["scope"] = "system"; $page["actions"] = $pageActions[$page["key"]] ?? ["view"]; }
        unset($page);
        $organisationActions = [
            "portal.dashboard" => ["view"], "portal.shipments" => ["view", "add", "edit", "export"],
            "portal.direct_intake" => ["view", "add"], "portal.documents" => ["view", "add", "delete", "export"],
            "portal.appointments" => ["view", "add", "export"], "portal.passes" => ["view", "export"],
            "portal.vehicles" => ["view", "add", "edit", "approve", "reject", "delete", "export"], "portal.drivers" => ["view", "add", "edit", "approve", "reject", "delete", "export"],
            "portal.driver_assignments" => ["view", "edit"], "portal.invoices" => ["view", "add", "export"],
            "portal.payments" => ["view", "add", "export"], "portal.statement" => ["view", "export"],
            "portal.credit" => ["view", "add"], "portal.users" => ["view", "manage", "add", "delete"],
            "portal.access_control" => ["view", "add", "edit", "delete", "assign"], "account.profile" => ["view", "edit"],
            "account.sessions" => ["view", "edit", "delete"], "account.security" => ["view", "edit"],
        ];
        foreach ($organisation as &$page) { $page["scope"] = "organisation"; $page["actions"] = $organisationActions[$page["key"]] ?? ["view"]; }
        unset($page);
        // The application routes and actions are the source of truth. Do not
        // let stale or manually-added catalog rows expose permissions for
        // pages or controls that do not exist in the application.
        return ["system" => $system, "organisation" => $organisation];
    }

    function access_control_json_body(): array {
        $raw = file_get_contents("php://input");
        $decoded = json_decode($raw ?: "", true);
        return is_array($decoded) ? $decoded : $_POST;
    }

    function access_control_actor(PDO $conn, object $user): array {
        $isSystemAdmin = ($user->account_type ?? "") === "system" && (bool)($user->is_system_admin ?? false);
        $isOrganisationAdmin = (bool)($user->is_organisation_admin ?? false);
        return ["system_admin" => $isSystemAdmin, "organisation_admin" => $isOrganisationAdmin];
    }

    function access_control_has_group_page_action(PDO $conn, object $user, string $action): bool {
        $actor = access_control_actor($conn, $user);
        if ($actor["system_admin"] || $actor["organisation_admin"]) return true;
        if (empty($user->access_control_enabled)) return false;

        $scope = ($user->account_type ?? "") === "system" ? "system" : "organisation";
        $page = $scope === "system" ? "admin.access_control" : "portal.access_control";
        $query = $conn->prepare("SELECT p.action_key FROM users u INNER JOIN access_groups g ON g.id = u.access_group_id INNER JOIN access_group_permissions p ON p.access_group_id = g.id WHERE u.id = :user_id AND u.access_control_enabled = 1 AND g.scope = :scope AND (g.organisation_id <=> :organisation_id) AND p.page_key = :page_key");
        $query->execute([
            ":user_id" => $user->id,
            ":scope" => $scope,
            ":organisation_id" => $scope === "organisation" ? ($user->organisation_id ?? null) : null,
            ":page_key" => $page
        ]);
        $grantedActions = array_fill_keys($query->fetchAll(PDO::FETCH_COLUMN), true);
        return isset($grantedActions["view"]) && ($action === "view" || isset($grantedActions[$action]));
    }

    function access_control_require_group_page_action(PDO $conn, object $user, string $action): void {
        if (access_control_has_group_page_action($conn, $user, $action)) return;
        http_response_code(403);
        throw new RuntimeException("You don't have permission to " . $action . " on the access control page.");
    }

    function access_control_has_page_permission(PDO $conn, object $user, string $page, string $action = "view"): bool {
        if (empty($user->access_control_enabled)) return true;
        $actor = access_control_actor($conn, $user);
        if ($actor["system_admin"] || $actor["organisation_admin"]) return true;
        $scope = ($user->account_type ?? "") === "system" ? "system" : "organisation";
        $stmt = $conn->prepare("SELECT 1 FROM users u INNER JOIN access_groups ag ON ag.id = u.access_group_id INNER JOIN access_group_permissions p ON p.access_group_id = ag.id WHERE u.id = :user_id AND ag.scope = :scope AND (ag.organisation_id <=> :organisation_id) AND p.page_key = :page_key AND p.action_key = :action_key LIMIT 1");
        $stmt->execute([
            ":user_id" => $user->id, ":scope" => $scope,
            ":organisation_id" => $scope === "organisation" ? ($user->organisation_id ?? null) : null,
            ":page_key" => $page, ":action_key" => $action
        ]);
        return (bool)$stmt->fetchColumn();
    }

    function access_control_request_page(string $requestPath, ?PDO $conn = null, ?object $user = null): ?string {
        $path = trim((string)(parse_url($requestPath, PHP_URL_PATH) ?: ""), "/");
        $path = preg_replace('#^(?:.*?/)?api/#i', "", $path) ?? $path;
        if ($conn !== null && $user !== null) {
            $scope = ($user->account_type ?? "") === "system" ? "system" : "organisation";
            $owner = $scope === "organisation" ? (string)($user->organisation_id ?? "") : "";
            try {
                $customPages = $conn->prepare("SELECT page_key, api_path FROM access_control_page_catalog WHERE scope = :scope AND scope_owner = :scope_owner AND api_path <> '' ORDER BY CHAR_LENGTH(api_path) DESC");
                $customPages->execute([":scope" => $scope, ":scope_owner" => $owner]);
                foreach ($customPages->fetchAll(PDO::FETCH_ASSOC) as $customPage) {
                    $prefix = trim((string)$customPage["api_path"], "/");
                    if ($path === $prefix || str_starts_with($path, $prefix . "/")) return (string)$customPage["page_key"];
                }
            } catch (Throwable $e) { /* Before migration, continue with built-in route mappings. */ }
        }
        $rules = [
            "admin/overview" => "admin.overview", "admin/organizations" => "admin.organisations", "admin/organisations" => "admin.organisations", "admin/users" => "admin.users",
            "admin/user" => "admin.users",
            "admin/enquiries" => "admin.enquiries",
            "admin/config/organisation/update" => "admin.configuration.organisation", "admin/config/organisation/remove" => "admin.configuration.organisation", "admin/config/organisation" => "admin.configuration.organisation",
            "admin/config/terminal/update" => "admin.configuration.terminal", "admin/config/terminal" => "admin.configuration.terminal",
            "admin/config/cargo/update" => "admin.configuration.cargo", "admin/config/cargo" => "admin.configuration.cargo",
            "admin/config/documents/update" => "admin.configuration.documents", "admin/config/documents" => "admin.configuration.documents",
            "admin/config/gate-lane/update" => "admin.configuration.gate_lanes", "admin/config/gate-lanes" => "admin.configuration.gate_lanes",
            "admin/config/gate/update" => "admin.configuration.gate", "admin/config/gate" => "admin.configuration.gate",
            "admin/config/location/update" => "admin.configuration.locations", "admin/config/locations" => "admin.configuration.locations",
            "admin/config/integrations/update" => "admin.configuration.integrations", "admin/config/integrations" => "admin.configuration.integrations",
            "admin/config/maintenance/update" => "admin.configuration.maintenance", "admin/config/maintenance" => "admin.configuration.maintenance",
            "admin/config/notifications/update" => "admin.configuration.notifications", "admin/config/notifications" => "admin.configuration.notifications",
            "admin/config/security/update" => "admin.configuration.security", "admin/config/security" => "admin.configuration.security",
            "admin/config/storage/update" => "admin.configuration.storage", "admin/config/storage" => "admin.configuration.storage",
            "admin/config/financial/update" => "admin.configuration.financial", "admin/config/financial" => "admin.configuration.financial",
            "admin/config/equipment/update" => "admin.configuration.equipment", "admin/config/equipment" => "admin.configuration.equipment",
            "admin/config/customs-tariffs/update" => "admin.configuration.customs_tariffs", "admin/config/customs-tariffs" => "admin.configuration.customs_tariffs",
            "admin/config/search-location" => "admin.configuration.locations",
            "admin/config/hub" => "admin.configuration",
            "my-sessions" => "account.sessions", "my-profile" => "account.profile", "auth/profile" => "account.profile",
            "auth/change-password" => "account.security", "auth/mfa/setup" => "account.security",
            "organisation/my-registration" => "account.profile", "organisation/submit-registration" => "account.profile",
            "operations/audit" => "admin.audit",
            "operations/dashboard" => "operations.dashboard", "operations/manifests/review" => "operations.manifest_review", "operations/manifests" => "operations.manifest_intake",
            "operations/manifest" => "operations.manifest_intake", "operations/shipments" => "operations.shipment_review",
            "operator/shipments" => "operations.shipment_review", "operations/receiving" => "operations.receiving",
            "receiving" => "operations.receiving", "operations/inventory" => "operations.inventory", "inventory" => "operations.inventory",
            "operations/yards" => "operations.yard", "operations/yard" => "operations.yard", "yards" => "operations.yard", "operations/warehouses" => "operations.warehouse", "operations/warehouse" => "operations.warehouse",
            "operations/documents" => "operations.documentation", "operations/examination" => "operations.examinations",
            "operations/manifests/validate" => "operations.manifest_review", "operations/manifests/flag" => "operations.manifest_review", "operations/manifests/match" => "operations.manifest_review",
            "examination" => "operations.examinations", "operations/holds" => "operations.holds", "operations/overstay" => "operations.overstay",
            "gate/" => "gate.in", "appointments/operations" => "gate.appointments", "appointments" => "portal.appointments",
            "finance/invoices" => "finance.invoices", "finance/payments" => "finance.payments", "finance/credit" => "finance.credit",
            "credit-tiers" => "finance.credit_tiers", "finance/approvals" => "finance.approvals", "finance/reconciliation" => "finance.reconciliation",
            "finance/tax" => "finance.tax", "finance/collections" => "finance.collections", "finance/dashboard" => "finance.dashboard",
            "credit/apply" => "portal.credit", "gate-passes" => "portal.passes",
            "reports/data" => "reports.operations", "portal/users" => "portal.users", "portal/user" => "portal.users",
            "portal/manifest/shipment-search" => "portal.shipments", "portal/shipments" => "portal.shipments", "portal/shipment" => "portal.shipments", "portal/direct-intake" => "portal.direct_intake",
            "portal/documents" => "portal.documents", "portal/finance/checkout" => "portal.payments", "portal/finance/verify" => "portal.payments",
            "portal/finance/overstay" => "portal.payments", "portal/finance" => "portal.invoices", "portal/credit" => "portal.credit",
            "portal/appointments" => "portal.appointments", "portal/passes" => "portal.passes", "portal/vehicles" => "portal.vehicles",
            "vehicles" => "portal.vehicles", "driver/assign" => "portal.driver_assignments", "driver/unassign" => "portal.driver_assignments", "driver/" => "portal.drivers", "drivers/assignments" => "portal.driver_assignments", "drivers" => "portal.drivers",
        ];
        uksort($rules, fn($a, $b) => strlen($b) <=> strlen($a));
        foreach ($rules as $prefix => $key) {
            if ($prefix !== "gate/" && $prefix !== "driver/" && ($path === $prefix || str_starts_with($path, $prefix . "/"))) return $key;
            if ($prefix === "gate/" && str_starts_with($path, "gate/")) return preg_match('#^gate/(?:appointments|appointment)#', $path) ? "gate.appointments" : (str_contains($path, "/out") ? "gate.out" : "gate.in");
            if ($prefix === "driver/" && str_starts_with($path, "driver/")) return "portal.drivers";
        }
        return null;
    }

    function access_control_request_action(string $path, string $method): string {
        $requestPath = strtolower(trim((string)(parse_url($path, PHP_URL_PATH) ?: ""), "/"));
        $requestPath = preg_replace('#^(?:.*?/)?api/#i', "", $requestPath) ?? $requestPath;
        if (preg_match('#^reports/data/?$#', $requestPath)) return "view";
        if (in_array($requestPath, ["admin/config/gate-lanes", "admin/config/search-location", "operations/audit", "operations/documents", "gate/passes/verify"], true)) return "view";
        if (preg_match('#(?:^|/)(?:export|download)(?:/|$)#', $requestPath)) return "export";
        if (preg_match('#^operations/manifests/(?:save|upload)/?$#', $requestPath)) return "new_intake";
        if (preg_match('#^operations/manifests/(?:invite-link|invite-consignee)/?$#', $requestPath)) return "new_intake";
        if (preg_match('#^operations/manifests/(?:validate|flag|match)(?:/|$)#', $requestPath)) return "edit";
        if (preg_match('#(?:^|/)operations/receiving/save/?$#', $requestPath)) return "new_receiving";
        if (preg_match('#(?:^|/)operations/(?:yards|warehouses)/save/?$#', $requestPath)) return "new_placement";
        if (preg_match('#(?:^|/)operations/inventory/note/?$#', $requestPath)) return "add";
        if (preg_match('#^admin/users/(?:suspend|reactivate|reset-mfa)/#', $requestPath) || preg_match('#^admin/users/[0-9a-z-]+/?$#', $requestPath)) return "manage";
        if (preg_match('#^portal/user/invite/resend/?$#', $requestPath)) return "add";
        if (preg_match('#(?:^|/)approve(?:/|$)#', $requestPath)) return "approve";
        if (preg_match('#(?:^|/)reject(?:/|$)#', $requestPath)) return "reject";
        if (preg_match('#^admin/config/hub/?$#', $requestPath)) return "view";
        if (preg_match('#(?:^|/)portal/finance/verify/?$#', $requestPath)) return "add";
        if (preg_match('#^operations/manifests/(?:shipments|organisations|agents|suggestions|reference)/?$#', $requestPath)) return "view";
        if (preg_match('#(?:^|/)(?:search|lookup|eligible-shipments|all|details|single|options)(?:/|$)#', $requestPath)) return "view";
        if (strtoupper($method) === "GET" || strtoupper($method) === "HEAD") return "view";
        if (preg_match('#/finance/approvals/?$#', $requestPath)) return "edit";
        if (preg_match('#(?:^|/)finance/payments/reconcile/?$#', $requestPath)) return "edit";
        if (preg_match('#(?:^|/)portal/users?/(?:invite|remove)(?:/|$)#', $requestPath)) return str_contains($requestPath, "remove") ? "delete" : "add";
        $tail = $requestPath;
        if (preg_match('#(?:resend|reactivate|activate)(?:/|$)#', $tail)) return "edit";
        if (preg_match('#(?:delete|deleted|remove|revoke)(?:/|$)#', $tail)) return "delete";
        if (preg_match('#(?:add|create|invite|new|book|apply|upload|uploads|checkout)(?:/|$)#', $tail)) return "add";
        if (preg_match('#(?:update|edit|release|transition|decision|start|finish|review|verify|reconcile|status|change|note|pass|suspend|avatar|submit|assign|unassign)(?:/|$)#', $tail)) return "edit";
        if (strtoupper($method) === "DELETE") return "delete";
        if (in_array(strtoupper($method), ["PUT", "PATCH"], true)) return "edit";
        $payload = $_POST;
        if (!empty($payload["id"]) || !empty($payload["record_id"])) return "edit";
        return strtoupper($method) === "POST" ? "add" : "edit";
    }

    /** Leave record reads to the existing auth rules; keep export and write checks enforced. */
    function access_control_is_read_request(string $path, string $method): bool {
        $method = strtoupper($method);
        if (in_array($method, ["GET", "HEAD", "OPTIONS"], true)) {
            $requestPath = strtolower(trim((string)(parse_url($path, PHP_URL_PATH) ?: ""), "/"));
            $requestPath = preg_replace('#^(?:.*?/)?api/#i', "", $requestPath) ?? $requestPath;
            return !preg_match('#(?:^|/)(?:export|download)(?:/|$)#', $requestPath);
        }
        return $method === "POST" && access_control_request_action($path, $method) === "view";
    }

    function access_control_enforce_request(PDO $conn, object $user): void {
        $requestPath = (string)($_SERVER["REQUEST_URI"] ?? "");
        $path = trim((string)(parse_url($requestPath, PHP_URL_PATH) ?: ""), "/");
        $path = preg_replace('#^(?:.*?/)?api/#i', "", $path) ?? $path;
        if (in_array($path, ["get-profile", "activity/recent"], true) || str_starts_with($path, "access-control/")) return;
        if (in_array($path, ["logout", "save-quote", "customs-duty/estimate"], true) || str_starts_with($path, "public/") || str_starts_with($path, "auth/invite/") || str_starts_with($path, "auth/password/")) return;
        $actor = access_control_actor($conn, $user);
        if ($actor["system_admin"] || $actor["organisation_admin"]) return;
        $method = strtoupper((string)($_SERVER["REQUEST_METHOD"] ?? "GET"));
        if (access_control_is_read_request($requestPath, $method)) return;
        $page = access_control_request_page($requestPath, $conn, $user);
        if ($page === null) {
            http_response_code(403);
            echo json_encode(["error" => true, "data" => "This API route has not been added to the access-control catalog.", "message" => "Access denied.", "code" => "ACCESS_CONTROL_NOT_CONFIGURED"], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            exit;
        }
        $scope = ($user->account_type ?? "") === "system" ? "system" : "organisation";
        $requestRoute = trim((string)(parse_url($requestPath, PHP_URL_PATH) ?: ""), "/");
        $apiRoute = preg_replace('#^(?:.*?/)?api/#i', "", $requestRoute) ?? $requestRoute;
        $pageCandidates = [$page];
        if ($page === "admin.configuration" && $apiRoute === "admin/config/hub") {
            $pageCandidates = [];
            foreach (access_control_catalog($conn, "system", null)["system"] as $catalogPage) {
                if (str_starts_with($catalogPage["key"], "admin.configuration.")) $pageCandidates[] = $catalogPage["key"];
            }
        }
        if ($apiRoute === "operations/manifests/export") { $page = "operations.manifest_intake"; $pageCandidates = [$page]; }
        if ($apiRoute === "operations/manifests" || $apiRoute === "operations/manifests/index") {
            $page = "operations.manifest_intake";
            $pageCandidates = ["operations.manifest_intake", "operations.manifest_review"];
        }
        if ($scope === "organisation" && $apiRoute === "portal/finance") {
            if (strtoupper((string)($_SERVER["REQUEST_METHOD"] ?? "GET")) === "GET") $pageCandidates = ["portal.invoices", "portal.payments", "portal.statement"];
            else { $page = "portal.payments"; $pageCandidates = ["portal.payments"]; }
        }
        if (str_ends_with($apiRoute, "reports/data")) {
            $report = strtolower((string)($_POST["report"] ?? "operations"));
            if (in_array($report, ["operations", "financial", "compliance"], true)) { $page = "reports." . $report; $pageCandidates = [$page]; }
        }
        if ($scope === "system") {
            $systemPageMap = ["portal.appointments" => "gate.appointments", "portal.vehicles" => "gate.in", "portal.drivers" => "gate.in", "portal.passes" => "gate.out"];
            $page = $systemPageMap[$page] ?? $page;
            $pageCandidates = [$page];
        } elseif ($page === "portal.credit" && str_starts_with($requestRoute, "credit/")) {
            $page = "portal.credit";
        }
        if ($apiRoute === "gate/decision" && strtoupper((string)($_POST["direction"] ?? "")) === "OUT") { $page = "gate.out"; $pageCandidates = ["gate.out"]; }
        $action = access_control_request_action($requestPath, $method);
        $allowedActions = [];
        foreach (access_control_catalog($conn, $scope, $scope === "organisation" ? ($user->organisation_id ?? "") : null)[$scope] as $catalogPage) {
            if ($catalogPage["key"] === $page || in_array($catalogPage["key"], $pageCandidates, true)) {
                $allowedActions = array_merge($allowedActions, $catalogPage["actions"]);
            }
        }
        if (!in_array($action, $allowedActions, true)) {
            $segments = array_reverse(explode("/", strtolower(trim($apiRoute, "/"))));
            foreach ($segments as $segment) {
                $candidateAction = str_replace("-", "_", $segment);
                if (in_array($candidateAction, $allowedActions, true)) { $action = $candidateAction; break; }
            }
        }
        if (!in_array($action, $allowedActions, true)) {
            http_response_code(403);
            echo json_encode(["error" => true, "data" => "This action is not available for the requested page.", "message" => "Access denied.", "code" => "ACCESS_ACTION_NOT_CONFIGURED"], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            exit;
        }
        $candidatePlaceholders = [];
        $parameters = [":user_id" => $user->id, ":scope" => $scope, ":organisation_id" => $scope === "organisation" ? ($user->organisation_id ?? null) : null, ":action_key" => $action, ":action_key_view" => $action];
        foreach ($pageCandidates as $index => $candidate) { $candidatePlaceholders[] = ":page_" . $index; $parameters[":page_" . $index] = $candidate; }
        $stmt = $conn->prepare("SELECT 1 FROM users u INNER JOIN access_groups ag ON ag.id = u.access_group_id INNER JOIN access_group_permissions p ON p.access_group_id = ag.id WHERE u.id = :user_id AND u.access_control_enabled = 1 AND ag.scope = :scope AND (ag.organisation_id <=> :organisation_id) AND p.page_key IN (" . implode(",", $candidatePlaceholders) . ") AND p.action_key = :action_key AND (:action_key_view = 'view' OR EXISTS (SELECT 1 FROM access_group_permissions pv WHERE pv.access_group_id = ag.id AND pv.page_key = p.page_key AND pv.action_key = 'view')) LIMIT 1");
        $stmt->execute($parameters);
        if (!$stmt->fetchColumn()) {
            http_response_code(403);
            echo json_encode(["error" => true, "data" => "You do not have permission to " . $action . " this page.", "message" => "Access denied.", "code" => "ACCESS_DENIED"], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            exit;
        }
    }
}
