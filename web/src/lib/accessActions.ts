const genericActionLabels: Record<string, string> = {
	view: "View",
	export: "Export",
	new_intake: "New intake",
	new_receiving: "New receiving",
	new_placement: "New placement",
	manage: "Manage",
	approve: "Approve",
	reject: "Reject",
	assign: "Assign",
	book: "Book appointment",
	pay: "Pay",
	upload: "Upload",
	configure: "Configure",
	add: "Add",
	edit: "Edit",
	delete: "Delete",
};

const pageActionLabels: Record<string, Record<string, string>> = {
	"admin.access_control": { add: "Create access group", edit: "Edit access group", delete: "Delete access group", assign: "Assign users to groups" },
	"portal.access_control": { add: "Create access group", edit: "Edit access group", delete: "Delete access group", assign: "Assign users to groups" },
	"admin.users": { add: "Add user", manage: "Manage user" },
	"admin.organisations": { approve: "Approve organisation", reject: "Reject organisation" },
	"admin.enquiries": { edit: "Update follow-up status" },
	"operations.manifest_review": { edit: "Review manifest" },
	"operations.shipment_review": { edit: "Review shipment" },
	"operations.documentation": { edit: "Submit document review", delete: "Remove document" },
	"operations.examinations": { add: "Schedule examination or add finding", edit: "Record or review examination" },
	"operations.inventory": { add: "Add operational note" },
	"operations.holds": { add: "Place hold", edit: "Release hold" },
	"gate.in": { edit: "Process gate-in movement" },
	"gate.out": { edit: "Process gate-out movement" },
	"finance.invoices": { add: "Issue invoice" },
	"finance.payments": { add: "Record payment", edit: "Reconcile payment" },
	"finance.credit_tiers": { add: "Create credit tier", edit: "Edit credit tier" },
	"finance.approvals": { edit: "Review application" },
	"finance.tax": { edit: "Edit tax rules" },
	"finance.reconciliation": { edit: "Reconcile receipt" },
	"admin.configuration.organisation": { add: "Add licence or document", delete: "Remove file, document, or licence" },
	"admin.configuration.terminal": { delete: "Remove terminal item" },
	"admin.configuration.cargo": { add: "Add state or transition" },
	"admin.configuration.documents": { add: "Add document type", delete: "Remove document type" },
	"admin.configuration.gate": { add: "Add blackout or requirement", delete: "Remove blackout or requirement" },
	"admin.configuration.gate_lanes": { add: "Add gate lane" },
	"admin.configuration.locations": { add: "Add location", edit: "Edit location" },
	"admin.configuration.integrations": { add: "Add bank account", delete: "Remove integration item" },
	"admin.configuration.maintenance": { add: "Add maintenance notice", delete: "Remove maintenance notice" },
	"admin.configuration.notifications": { add: "Add notification event" },
	"admin.configuration.security": { edit: "Edit security settings" },
	"admin.configuration.storage": { add: "Add storage tier", delete: "Remove storage tier" },
	"admin.configuration.financial": { edit: "Edit financial rules" },
	"admin.configuration.customs_tariffs": { add: "Add tariff", edit: "Edit tariff" },
	"admin.configuration.equipment": { add: "Add equipment", edit: "Edit equipment" },
	"portal.shipments": { add: "Submit shipment", edit: "Edit or resolve shipment" },
	"portal.direct_intake": { add: "Submit intake request" },
	"portal.documents": { add: "Upload document", delete: "Delete document" },
	"portal.appointments": { add: "Book appointment" },
	"portal.vehicles": { add: "Add vehicle", edit: "Manage vehicle status or details", delete: "Delete vehicle" },
	"portal.drivers": { add: "Add driver", edit: "Manage driver status or details", delete: "Delete driver" },
	"portal.driver_assignments": { edit: "Confirm assignment" },
	"portal.invoices": { add: "Pay invoice" },
	"portal.payments": { add: "Submit payment" },
	"portal.credit": { add: "Start credit application" },
	"portal.users": { add: "Send or resend invite", manage: "Manage users", delete: "Remove user" },
};

export function accessActionLabel(pageKey: string, actionKey: string): string {
	return pageActionLabels[pageKey]?.[actionKey] ?? genericActionLabels[actionKey] ?? actionKey.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const compatibleActions: Record<string, string[]> = {
	add: ["new_intake", "new_receiving", "new_placement"],
	new_intake: ["add"],
	new_receiving: ["add"],
	new_placement: ["add"],
	edit: ["manage", "new_intake", "new_receiving", "new_placement"],
	manage: ["edit"],
	approve: ["edit"],
	reject: ["edit"],
	delete: ["manage", "edit", "new_intake", "new_receiving", "new_placement"],
	book: ["add"],
	pay: ["add"],
	upload: ["add"],
	issue: ["add"],
	invite: ["add", "manage"],
	assign: ["edit"],
};

/** Infer the catalog action represented by a control's visible label. */
export function inferAccessAction(label: string, pageActions: string[] = []): string | null {
	const text = label.toLowerCase().replace(/\s+/g, " ").trim();
	if (!text) return null;
	if (/^(all|new|pending|active|inactive|completed|failed|issued|paid|unpaid|overdue|cancelled|canceled|rejected|approved|released|draft|open|closed|reviewed|scheduled|processing|unallocated|available|unavailable|verified|unverified|invited|suspended|expired|passed)$/.test(text)) return "view";
	let action: string | null = null;

	if (/\b(export|download)\b/.test(text)) action = "export";
	else if (/\bnew intake\b|\b(?:start|submit) intake\b/.test(text)) action = "new_intake";
	else if (/\bnew receiving\b|\b(?:save|submit|confirm|complete) receiving\b/.test(text)) action = "new_receiving";
	else if (/\bnew placement\b|\b(?:save|submit|complete) placement\b/.test(text)) action = "new_placement";
	else if (/\bapprove\b/.test(text)) action = "approve";
	else if (/\breject\b/.test(text)) action = "reject";
	else if (/\b(?:suspend|reactivate|reset mfa|manage users?|manage user|manage)\b/.test(text)) action = "manage";
	else if (/\b(delete|remove|revoke|erase)\b/.test(text)) action = "delete";
	else if (/\b(book|schedule)\b/.test(text)) action = "book";
	else if (/\b(pay|payment|remittance)\b/.test(text)) action = "pay";
	else if (/\bupload\b/.test(text)) action = "upload";
	else if (/\b(issue|create|add|invite|new|record|apply|submit)\b/.test(text)) action = /\b(invite|resend invite)\b/.test(text) ? "invite" : "add";
	else if (/\b(assign|unassign)\b/.test(text)) action = "assign";
	else if (/\b(enable|disable|activate|deactivate|toggle|switch)\b/.test(text)) action = "edit";
	else if (/\b(manage two.factor|edit|update|save|release|transition|start|finish|review|verify|reconcile|change|resolve|flag|admit|refer|complete|receive|gate.in|gate.out)\b/.test(text)) action = "edit";
	else if (/\b(search|filter|refresh|retry|try again|print|view|open|details|back|close|cancel|clear|all|next|previous|continue|help|copy|select|profile|notifications|logout|sign out|generate report|run report|preview)\b/.test(text)) action = "view";
	else if (/\breport\b/.test(text)) action = "view";

	if (!action || pageActions.length === 0 || pageActions.includes(action)) return action;
	return compatibleActions[action]?.find((candidate) => pageActions.includes(candidate)) ?? action;
}
