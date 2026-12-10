export type AccessPageRoute = { path: string; key: string; exact?: boolean; actions?: string[]; api_path?: string; name?: string; scope?: string; is_custom?: boolean };

// Add every protected route here when it is introduced in router.tsx. The
// canonical page keys and editable actions are validated by the API catalog.
const accessPageRoutes: AccessPageRoute[] = [
	{ path: "/admin", key: "admin.overview", exact: true },
	{ path: "/admin/organisations", key: "admin.organisations" }, { path: "/admin/users", key: "admin.users" }, { path: "/admin/user", key: "admin.users" },
	{ path: "/admin/enquiries", key: "admin.enquiries" }, { path: "/admin/access-control", key: "admin.access_control" },
	{ path: "/admin/configuration", key: "admin.configuration" }, { path: "/admin/audit", key: "admin.audit" },
	{ path: "/admin/configuration/organisation", key: "admin.configuration.organisation" },
	{ path: "/admin/configuration/terminal", key: "admin.configuration.terminal" },
	{ path: "/admin/configuration/cargo", key: "admin.configuration.cargo" },
	{ path: "/admin/configuration/documents", key: "admin.configuration.documents" },
	{ path: "/admin/configuration/gate-lanes", key: "admin.configuration.gate_lanes" },
	{ path: "/admin/configuration/gate", key: "admin.configuration.gate" },
	{ path: "/admin/configuration/locations", key: "admin.configuration.locations" },
	{ path: "/admin/configuration/integrations", key: "admin.configuration.integrations" },
	{ path: "/admin/configuration/maintenance", key: "admin.configuration.maintenance" },
	{ path: "/admin/configuration/notifications", key: "admin.configuration.notifications" },
	{ path: "/admin/configuration/security", key: "admin.configuration.security" },
	{ path: "/admin/configuration/storage", key: "admin.configuration.storage" },
	{ path: "/admin/configuration/financial", key: "admin.configuration.financial" },
	{ path: "/admin/configuration/customs-tariffs", key: "admin.configuration.customs_tariffs" },
	{ path: "/admin/configuration/equipment", key: "admin.configuration.equipment" },
	{ path: "/my-profile", key: "account.profile" }, { path: "/profile/edit", key: "account.profile" },
	{ path: "/session-management", key: "account.sessions" }, { path: "/change-password", key: "account.security" }, { path: "/mfa/setup", key: "account.security" },
	{ path: "/organisation-resubmit", key: "account.profile" }, { path: "/organisation/review", key: "account.profile" },
	{ path: "/operations/dashboard", key: "operations.dashboard" }, { path: "/operations/manifest", key: "operations.manifest_intake" },
	{ path: "/operations/manifests/intake", key: "operations.manifest_intake" },
	{ path: "/operations", key: "operations.dashboard", exact: true },
	{ path: "/operations/manifests", key: "operations.manifest_review" }, { path: "/operations/shipments", key: "operations.shipment_review" },
	{ path: "/operations/receiving", key: "operations.receiving" }, { path: "/operations/inventory", key: "operations.inventory" },
	{ path: "/operations/yard", key: "operations.yard" }, { path: "/operations/warehouse", key: "operations.warehouse" },
	{ path: "/operations/documentation", key: "operations.documentation" }, { path: "/operations/examinations", key: "operations.examinations" },
	{ path: "/operations/overrides", key: "operations.documentation" },
	{ path: "/operations/holds", key: "operations.holds" }, { path: "/operations/overstay", key: "operations.overstay" },
	{ path: "/gate/dashboard", key: "gate.dashboard" }, { path: "/gate/appointments", key: "gate.appointments" }, { path: "/gate/appointment", key: "gate.appointments" },
	{ path: "/gate", key: "gate.dashboard", exact: true },
	{ path: "/gate/in", key: "gate.in" }, { path: "/gate/out", key: "gate.out" },
	{ path: "/finance/dashboard", key: "finance.dashboard" }, { path: "/finance/invoices", key: "finance.invoices" },
	{ path: "/finance", key: "finance.dashboard", exact: true },
	{ path: "/finance/payments", key: "finance.payments" }, { path: "/finance/credit-tiers", key: "finance.credit_tiers" },
	{ path: "/finance/credit", key: "finance.credit" }, { path: "/finance/collections", key: "finance.collections" },
	{ path: "/finance/approvals", key: "finance.approvals" }, { path: "/finance/tax", key: "finance.tax" }, { path: "/finance/reconciliation", key: "finance.reconciliation" },
	{ path: "/reports/operations", key: "reports.operations" }, { path: "/reports/financial", key: "reports.financial" }, { path: "/reports/compliance", key: "reports.compliance" },
	{ path: "/reports", key: "reports.operations", exact: true },
	{ path: "/portal/dashboard", key: "portal.dashboard" }, { path: "/portal/shipments", key: "portal.shipments" }, { path: "/portal/shipment", key: "portal.shipments" },
	{ path: "/portal", key: "portal.dashboard", exact: true },
	{ path: "/portal/direct-intake", key: "portal.direct_intake" }, { path: "/portal/documents", key: "portal.documents" }, { path: "/portal/appointments", key: "portal.appointments" },
	{ path: "/portal/passes", key: "portal.passes" }, { path: "/portal/vehicles", key: "portal.vehicles" }, { path: "/portal/vehicle", key: "portal.vehicles" },
	{ path: "/portal/drivers/assignments", key: "portal.driver_assignments" }, { path: "/portal/drivers", key: "portal.drivers" }, { path: "/portal/driver", key: "portal.drivers" },
	{ path: "/portal/invoices", key: "portal.invoices" }, { path: "/portal/payments", key: "portal.payments" }, { path: "/portal/statement", key: "portal.statement" },
	{ path: "/portal/credit", key: "portal.credit" }, { path: "/portal/users", key: "portal.users" }, { path: "/portal/access-control", key: "portal.access_control" },
];

export function accessPageForPath(pathname: string, catalogPages: AccessPageRoute[] = []): string | null {
	const path = pathname.replace(/\/+$/, "") || "/";
	const matchesRoute = (routePath: string) => {
		const pattern = routePath.split("/").map((part) => part.startsWith(":") ? "[^/]+" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("/");
		return new RegExp(`^${pattern}(?:/|$)`).test(path);
	};
	const dynamicMatch = [...catalogPages].sort((a, b) => b.path.length - a.path.length)
		.find((route) => route.path && matchesRoute(route.path));
	if (dynamicMatch) return dynamicMatch.key;
	const match = [...accessPageRoutes].sort((a, b) => b.path.length - a.path.length)
		.find((route) => route.exact ? path === route.path : path === route.path || path.startsWith(`${route.path}/`));
	return match?.key ?? null;
}

export function accessActionForPath(pathname: string): string | null {
	const path = ((pathname.split(/[?#]/, 1)[0] ?? "").replace(/\/+$/, "") || "/").toLowerCase();
	if (/^\/(?:admin|portal)\/access-control\/groups\/new$/.test(path)) return "add";
	if (/^\/(?:admin|portal)\/access-control\/groups\/[^/]+\/edit$/.test(path)) return "edit";
	if (path === "/operations/manifests/intake") return "new_intake";
	if (path === "/operations/receiving/new") return "new_receiving";
	if (/^\/operations\/(?:yard|yards|warehouse|warehouses)\/(?:new|place)$/.test(path)) return "new_placement";
	if (/^\/(?:admin\/user\/add|portal\/users\/invite|portal\/shipment\/new|portal\/direct-intake|portal\/vehicle\/add|portal\/driver\/add|portal\/appointments\/book|portal\/credit\/apply|finance\/invoices\/new|finance\/payments\/new|finance\/credit-tiers\/new|operations\/examinations\/schedule)$/.test(path)) return "add";
	if (/^\/admin\/users\/[^/]+$/.test(path)) return "manage";
	if (/^\/(?:portal\/shipment\/edit\/[^/]+|portal\/vehicle\/edit\/[^/]+|portal\/driver\/edit\/[^/]+|finance\/credit-tiers\/[^/]+|operations\/holds\/[^/]+\/release)$/.test(path)) return "edit";
	return null;
}
