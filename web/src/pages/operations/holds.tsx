import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { Link } from "@/components/router-link";
import {
	AlertCircle,
	CheckCircle2,
	Clock,
	Download,
	Filter,
	Lock,
	Plus,
	RefreshCw,
	Search,
	ShieldAlert,
	Unlock,
} from "lucide-react";
import { AppShell, Metric, StatusBadge } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type HoldPolicy = {
	policy_key: string;
	hold_type: string;
	authority_required: boolean;
	reference_required: boolean;
	release_reason_required: boolean;
};

type HoldRecord = {
	id: string;
	shipment_id: string;
	shipment_reference: string | null;
	consignee: string | null;
	organisation: string | null;
	container_id: string | null;
	container_no: string | null;
	container_no_snapshot: string | null;
	container_scoped: boolean;
	policy_key: string;
	hold_type: string;
	reason: string;
	authority_name: string | null;
	authority_reference: string | null;
	release_reason_required: boolean;
	placed_at: string;
	released_at: string | null;
	release_reason: string | null;
	placed_by_name: string | null;
	released_by_name: string | null;
	status: "Active" | "Released";
};

type HoldsResponse = { policies: HoldPolicy[]; holds: HoldRecord[] };
const labelClass = "block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft";

function formatDate(value: string | null | undefined) {
	if (!value) return "—";
	const date = new Date(value.replace(" ", "T"));
	return Number.isNaN(date.getTime())
		? value
		: date.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function csvCell(value: string | null | undefined) {
	return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function errorMessage(error: unknown, fallback: string) {
	const response = (error as { response?: { data?: Resp } })?.response?.data;
	if (typeof response?.message === "string") return response.message;
	if (typeof response?.data === "string") return response.data;
	return error instanceof Error ? error.message : fallback;
}

function policyTone(type: string): "critical" | "warning" | "info" {
	const value = type.toLowerCase();
	if (value.includes("customs") || value.includes("agency")) return "critical";
	if (value.includes("financial")) return "warning";
	return "info";
}

export default function OperationsHoldsRoute() {
	const location = useLocation();
	const navigate = useNavigate();
	const { id: releaseId } = useParams();
	const isPlacePage = location.pathname.endsWith("/new");
	const isReleasePage = location.pathname.endsWith("/release");
	const isFormPage = isPlacePage || isReleasePage;
	const [policies, setPolicies] = useState<HoldPolicy[]>([]);
	const [holds, setHolds] = useState<HoldRecord[]>([]);
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState("");
	const [saving, setSaving] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [typeFilter, setTypeFilter] = useState("ALL");
	const [containerNo, setContainerNo] = useState("");
	const [policyKey, setPolicyKey] = useState("");
	const [reason, setReason] = useState("");
	const [authorityName, setAuthorityName] = useState("");
	const [authorityReference, setAuthorityReference] = useState("");
	const [releaseReason, setReleaseReason] = useState("");

	const loadHolds = useCallback(async () => {
		setLoading(true);
		setLoadError("");
		try {
			const response = await http.get("/operations/holds/");
			const result = response.data as Resp;
			const data = result.code as HoldsResponse | null;
			if (result.error || !data || !Array.isArray(data.holds) || !Array.isArray(data.policies)) {
				throw new Error(typeof result.message === "string" ? result.message : "Could not load cargo holds.");
			}
			setPolicies(data.policies);
			setHolds(data.holds);
			setPolicyKey((current) => current || data.policies[0]?.policy_key || "");
		} catch (error) {
			const message = errorMessage(error, "Could not load cargo holds. Refresh and try again.");
			setLoadError(message);
			setHolds([]);
			setPolicies([]);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void loadHolds();
	}, [loadHolds]);

	const selectedPolicy = policies.find((policy) => policy.policy_key === policyKey) ?? null;
	const releaseHold = holds.find((hold) => hold.id === releaseId) ?? null;
	const typeOptions = useMemo(() => [...new Set(holds.map((hold) => hold.hold_type))].sort(), [holds]);
	const filteredHolds = useMemo(() => {
		const query = searchQuery.trim().toLowerCase();
		return holds.filter((hold) => {
			const matchesQuery = !query || [
				hold.container_no,
				hold.shipment_reference,
				hold.consignee,
				hold.organisation,
				hold.hold_type,
				hold.reason,
				hold.authority_name,
				hold.authority_reference,
			].some((value) => String(value ?? "").toLowerCase().includes(query));
			return matchesQuery &&
				(statusFilter === "ALL" || hold.status === statusFilter) &&
				(typeFilter === "ALL" || hold.hold_type === typeFilter);
		});
	}, [holds, searchQuery, statusFilter, typeFilter]);

	const activeCount = holds.filter((hold) => hold.status === "Active").length;
	const regulatoryCount = holds.filter((hold) => hold.status === "Active" && /customs|agency/i.test(hold.hold_type)).length;
	const today = new Date().toLocaleDateString("en-CA");
	const releasedToday = holds.filter((hold) => hold.released_at?.slice(0, 10) === today).length;

	const closeDialog = () => {
		navigate("/operations/holds");
		setContainerNo("");
		setReason("");
		setAuthorityName("");
		setAuthorityReference("");
		setReleaseReason("");
	};

	const handlePlaceHold = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!selectedPolicy) {
			toast.error("No active hold policy is configured.");
			return;
		}
		setSaving(true);
		try {
			const payload = new FormData();
			payload.append("container_no", containerNo.trim().toUpperCase());
			payload.append("policy_key", selectedPolicy.policy_key);
			payload.append("reason", reason.trim());
			payload.append("authority_name", authorityName.trim());
			payload.append("authority_reference", authorityReference.trim());
			const response = await http.post("/operations/holds/", payload);
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not place cargo hold.");
			toast.success("Cargo hold placed and recorded.");
			closeDialog();
			await loadHolds();
		} catch (error) {
			toast.error(errorMessage(error, "Could not place cargo hold."));
		} finally {
			setSaving(false);
		}
	};

	const handleReleaseHold = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!releaseHold) return;
		setSaving(true);
		try {
			const payload = new FormData();
			payload.append("id", releaseHold.id);
			payload.append("release_reason", releaseReason.trim());
			const response = await http.post("/operations/holds/release/", payload);
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not release cargo hold.");
			toast.success("Cargo hold released and recorded.");
			closeDialog();
			await loadHolds();
		} catch (error) {
			toast.error(errorMessage(error, "Could not release cargo hold."));
		} finally {
			setSaving(false);
		}
	};

	const exportRegister = () => {
		const columns: Array<[string, (hold: HoldRecord) => string | null | undefined]> = [
			["Container", (hold) => hold.container_no],
			["Shipment reference", (hold) => hold.shipment_reference],
			["Consignee", (hold) => hold.consignee],
			["Organisation", (hold) => hold.organisation],
			["Hold type", (hold) => hold.hold_type],
			["Reason", (hold) => hold.reason],
			["Authority", (hold) => hold.authority_name],
			["Authority reference", (hold) => hold.authority_reference],
			["Placed by", (hold) => hold.placed_by_name],
			["Placed at", (hold) => hold.placed_at],
			["Status", (hold) => hold.status],
			["Released by", (hold) => hold.released_by_name],
			["Released at", (hold) => hold.released_at],
			["Release reason", (hold) => hold.release_reason],
		];
		const rows = [
			columns.map(([label]) => csvCell(label)).join(","),
			...filteredHolds.map((hold) => columns.map(([, value]) => csvCell(value(hold))).join(",")),
		];
		const url = URL.createObjectURL(new Blob(["\uFEFF", rows.join("\r\n")], { type: "text/csv;charset=utf-8" }));
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = `trinu-holds-${new Date().toISOString().slice(0, 10)}.csv`;
		anchor.click();
		URL.revokeObjectURL(url);
	};

	return (
		<AppShell title="Holds & Exceptions" eyebrow="Operations · Gate & Release Interlocks">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Exception Control · Release Prevention</p>
					<h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">{isPlacePage ? "Place a cargo hold" : isReleasePage ? "Release a cargo hold" : "Active Holds & Regulatory Exceptions"}</h2>
					<p className="mt-2 max-w-2xl text-sm leading-6 text-ink-soft">
						Record and release container holds using the active cargo policy. Active holds pause storage accrual when configured and block gate-out.
					</p>
				</div>
				<div className="flex gap-2">
					{isFormPage && <Button variant="outline" className="border-line bg-paper" onClick={closeDialog}>Back to holds</Button>}
					{!isFormPage && <>
					<Button variant="outline" className="border-line bg-paper" onClick={exportRegister} disabled={filteredHolds.length === 0}>
						<Download className="size-4" /> Export Holds
					</Button>
					<Link to="/operations/holds/new" aria-disabled={policies.length === 0} className={`inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold text-white ${policies.length === 0 ? "pointer-events-none bg-ink/30" : "bg-coral hover:bg-carmine"}`}>
						<Plus className="size-4" /> Place Hold
					</Link>
					<Button variant="outline" className="border-line bg-paper" onClick={() => void loadHolds()} disabled={loading} aria-label="Refresh holds">
						<RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} />
					</Button>
					</>}
				</div>
			</div>

			{loadError && (
				<div className="flex flex-wrap items-center gap-2 rounded-lg border border-coral/30 bg-coral/5 p-3 text-sm text-coral">
					<AlertCircle className="size-4 shrink-0" /> <span className="flex-1">{loadError}</span><Button variant="outline" size="sm" disabled={loading} onClick={() => void loadHolds()}>{loading ? "Retrying…" : "Retry"}</Button>
				</div>
			)}
			{!isFormPage && !loading && !loadError && policies.length === 0 && (
				<div className="flex items-start gap-3 rounded-lg border border-amber-300/60 bg-amber-50 p-4 text-sm text-amber-900">
					<ShieldAlert className="mt-0.5 size-4 shrink-0" />
					<p>No enabled hold types were found in the current cargo policy. Configure hold policies before placing a hold.</p>
				</div>
			)}

			{isFormPage ? <section className="mx-auto w-full max-w-2xl rounded-xl bg-paper p-5 ring-1 ring-line sm:p-7">
				{loading ? <p className="py-8 text-center text-sm text-ink-soft">Loading hold policies…</p> : isPlacePage ? <form onSubmit={handlePlaceHold} className="space-y-4">
					<div><label className={labelClass} htmlFor="hold-container">Container Number</label><Input id="hold-container" required maxLength={50} placeholder="e.g. TRIU1234567" value={containerNo} onChange={(event) => setContainerNo(event.target.value)} className="mt-1.5 border-line bg-sand font-mono" /></div>
					<div><label className={labelClass} htmlFor="hold-policy">Hold Type</label><select id="hold-policy" required value={policyKey} onChange={(event) => setPolicyKey(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm outline-none">{policies.map((policy) => <option key={policy.policy_key} value={policy.policy_key}>{policy.hold_type}</option>)}</select></div>
					<div><label className={labelClass} htmlFor="hold-reason">Reason</label><textarea id="hold-reason" required minLength={5} maxLength={1000} rows={3} placeholder="Record the reason for placing this hold..." value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1.5 w-full rounded-md border border-line bg-sand p-3 text-sm outline-none" /></div>
					{selectedPolicy?.authority_required && <div><label className={labelClass} htmlFor="hold-authority">Responsible Authority</label><Input id="hold-authority" required maxLength={150} value={authorityName} onChange={(event) => setAuthorityName(event.target.value)} className="mt-1.5 border-line bg-sand" /></div>}
					{selectedPolicy?.reference_required && <div><label className={labelClass} htmlFor="hold-authority-ref">Authority Reference</label><Input id="hold-authority-ref" required maxLength={150} value={authorityReference} onChange={(event) => setAuthorityReference(event.target.value)} className="mt-1.5 border-line bg-sand font-mono" /></div>}
					<div className="flex justify-end gap-2 border-t border-line pt-4"><Button type="button" variant="outline" onClick={closeDialog} disabled={saving}>Cancel</Button><Button type="submit" className="bg-coral text-white hover:bg-carmine" disabled={saving || !selectedPolicy}>{saving ? "Saving…" : "Place Hold"}</Button></div>
				</form> : releaseHold ? <form onSubmit={handleReleaseHold} className="space-y-4">
					<div className="rounded-lg bg-sand p-3 text-sm"><p className="font-semibold">{releaseHold.container_no || releaseHold.shipment_reference} · {releaseHold.hold_type}</p><p className="mt-1 text-xs text-ink-soft">{releaseHold.reason}</p></div>
					<div><label className={labelClass} htmlFor="hold-release-reason">Release Reason {releaseHold.release_reason_required && <span>(required)</span>}</label><textarea id="hold-release-reason" required={releaseHold.release_reason_required} minLength={releaseHold.release_reason_required ? 5 : undefined} maxLength={1000} rows={3} placeholder="Record the clearance or decision supporting release..." value={releaseReason} onChange={(event) => setReleaseReason(event.target.value)} className="mt-1.5 w-full rounded-md border border-line bg-sand p-3 text-sm outline-none" /></div>
					<div className="flex justify-end gap-2 border-t border-line pt-4"><Button type="button" variant="outline" onClick={closeDialog} disabled={saving}>Cancel</Button><Button type="submit" className="bg-teal-deep text-white hover:bg-teal" disabled={saving}>{saving ? "Saving…" : "Release Hold"}</Button></div>
				</form> : <div className="py-8 text-center text-sm text-ink-soft">This hold could not be found in the current register.</div>}
			</section> : <>
			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<Metric label="Active Holds" value={loading ? "—" : String(activeCount)} detail="Current release blocks" tone="critical" icon={Lock} />
				<Metric label="Customs & Agency" value={loading ? "—" : String(regulatoryCount)} detail="Active regulatory holds" tone="warning" icon={ShieldAlert} />
				<Metric label="Released Today" value={loading ? "—" : String(releasedToday)} detail="Audited releases" tone="success" icon={Unlock} />
				<Metric label="Hold Types" value={String(policies.length)} detail="Enabled by cargo policy" tone="info" icon={CheckCircle2} />
			</div>

			<section className="rounded-xl bg-paper ring-1 ring-line">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
					<div className="relative min-w-[240px] flex-1">
						<Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
						<Input value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search container, shipment, authority, or reason..." className="h-10 border-line bg-sand pl-9 text-sm" />
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<span className="flex items-center gap-1 text-xs text-ink-soft"><Filter className="size-3.5" /> Status:</span>
						{["ALL", "Active", "Released"].map((status) => (
							<Button unstyled key={status} onClick={() => setStatusFilter(status)} className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${statusFilter === status ? "bg-ink text-sand" : "bg-sand text-ink-soft hover:bg-sand-2 hover:text-ink"}`}>
								{status === "ALL" ? "All" : status}
							</Button>
						))}
						<select aria-label="Filter by hold type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="h-8 rounded-md border border-line bg-sand px-2 text-xs">
							<option value="ALL">All types</option>
							{typeOptions.map((type) => <option key={type} value={type}>{type}</option>)}
						</select>
					</div>
				</div>

				<div className="overflow-x-auto">
					<table className="w-full min-w-[1000px] text-left text-sm">
						<thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
							<th className="px-4 py-3 font-medium">Container / Shipment</th><th className="px-4 py-3 font-medium">Consignee</th><th className="px-4 py-3 font-medium">Hold Type</th><th className="px-4 py-3 font-medium">Authority</th><th className="px-4 py-3 font-medium">Reason</th><th className="px-4 py-3 font-medium">Placed</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 text-right font-medium">Action</th>
						</tr></thead>
						<tbody className="divide-y divide-line">
							{loading ? <tr><td colSpan={8} className="px-4 py-12 text-center text-sm text-ink-soft"><Clock className="mx-auto mb-2 size-5" />Loading hold register…</td></tr> : filteredHolds.length === 0 ? <tr><td colSpan={8} className="px-4 py-12 text-center text-sm text-ink-soft">{loadError ? "Hold records could not be loaded." : "No holds match this view."}</td></tr> : filteredHolds.map((hold) => (
								<tr key={hold.id} className="transition-colors hover:bg-sand/60">
									<td className="px-4 py-3.5 font-mono text-xs"><span className="font-bold text-ink">{hold.container_no || "—"}</span><span className="block text-[10px] text-ink-soft">{hold.shipment_reference || "Shipment reference unavailable"}</span></td>
									<td className="px-4 py-3.5 text-xs font-medium text-ink">{hold.consignee || hold.organisation || "—"}</td>
									<td className="px-4 py-3.5"><StatusBadge label={hold.hold_type} tone={policyTone(hold.hold_type)} /></td>
									<td className="px-4 py-3.5 text-xs text-ink-soft">{hold.authority_name || "—"}{hold.authority_reference && <span className="block font-mono text-[10px]">{hold.authority_reference}</span>}</td>
									<td className="max-w-xs truncate px-4 py-3.5 text-xs text-ink" title={hold.reason}>{hold.reason}</td>
									<td className="px-4 py-3.5 text-xs text-ink-soft"><span>{formatDate(hold.placed_at)}</span><span className="block text-[10px]">{hold.placed_by_name || "Operator"}</span></td>
									<td className="px-4 py-3.5"><StatusBadge label={hold.status} tone={hold.status === "Active" ? "critical" : "success"} /></td>
									<td className="px-4 py-3.5 text-right">{hold.status === "Active" ? <Link to={`/operations/holds/${encodeURIComponent(hold.id)}/release`} onClick={() => setReleaseReason("")} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-semibold text-teal-deep hover:bg-teal/10"><Unlock className="size-3.5" /> Release</Link> : <span className="font-mono text-[10px] text-ink-soft">{formatDate(hold.released_at)}</span>}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<div className="flex items-center justify-between border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft"><span>Showing {filteredHolds.length} of {holds.length} recorded holds</span><span>Changes are recorded in the activity log</span></div>
			</section></>}
		</AppShell>
	);
}
