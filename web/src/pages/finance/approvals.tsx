import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, Clock3, Download, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell, Metric, StatusBadge, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type CreditApplication = {
	id: string;
	organisation_id: string;
	customer: string;
	tier: string | null;
	requested_limit: number;
	average_monthly_spend: number | null;
	bank_name: string;
	bank_contact: string | null;
	trade_reference_1: string;
	trade_reference_2: string | null;
	notes: string | null;
	status: string;
	reviewed_at: string | null;
	review_notes: string | null;
	created_at: string;
};
type ApprovalPayload = { applications?: CreditApplication[] };
const money = (amount: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(amount);
const date = (value: string | null) => { if (!value) return "—"; const parsed = new Date(value.replace(" ", "T")); return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString("en-NG", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
const statusName = (value: string) => value.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (character) => character.toUpperCase());

export default function FinanceApprovalsRoute() {
	const navigate = useNavigate();
	const { id: selectedId } = useParams();
	const isReviewPage = Boolean(selectedId);
	const [applications, setApplications] = useState<CreditApplication[]>([]);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [query, setQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [decision, setDecision] = useState("");
	const [reviewNotes, setReviewNotes] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/finance/approvals/");
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not load credit applications.");
			const payload = (result.code ?? {}) as ApprovalPayload;
			setApplications(Array.isArray(payload.applications) ? payload.applications : []);
		} catch (reason) {
			setApplications([]);
			setError(reason instanceof Error ? reason.message : "Could not load credit applications.");
		} finally { setLoading(false); }
	}, []);
	useEffect(() => { void load(); }, [load]);
	const selected = applications.find((application) => application.id === selectedId) ?? null;
	useEffect(() => { setDecision(""); setReviewNotes(selected?.review_notes ?? ""); }, [selected?.id]);

	const filtered = useMemo(() => {
		const search = query.trim().toLowerCase();
		return applications.filter((application) => `${application.customer} ${application.tier ?? ""} ${application.id} ${application.status}`.toLowerCase().includes(search) && (statusFilter === "ALL" || application.status === statusFilter));
	}, [applications, query, statusFilter]);
	const pending = applications.filter((application) => ["PENDING_REVIEW", "UNDER_REVIEW", "CHANGES_REQUESTED"].includes(application.status));
	const requestedValue = pending.reduce((sum, application) => sum + application.requested_limit, 0);
	const approved = applications.filter((application) => application.status === "APPROVED");

	const submitDecision = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!selected || !decision) return;
		setSaving(true);
		setError("");
		const form = new FormData();
		form.set("application_id", selected.id);
		form.set("decision", decision);
		form.set("review_notes", reviewNotes.trim());
		try {
			const response = await http.post("/finance/approvals/", form);
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not save this decision.");
			setReviewNotes("");
			setDecision("");
			navigate("/finance/approvals");
			await load();
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : "Could not save this decision.");
		} finally { setSaving(false); }
	};

	const exportCsv = () => {
		const columns = ["Application", "Organisation", "Credit tier", "Requested limit", "Average monthly spend", "Status", "Submitted", "Reviewed", "Review notes"];
		const rows = filtered.map((application) => [application.id, application.customer, application.tier, application.requested_limit, application.average_monthly_spend, statusName(application.status), application.created_at, application.reviewed_at, application.review_notes]);
		const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `trinu-credit-applications-${new Date().toLocaleDateString("en-CA")}.csv`; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	return (
		<AppShell title="Credit Applications" eyebrow="Finance · Approvals">
			<div className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Finance workspace · Credit decisions</p><h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{isReviewPage ? "Review a credit application" : "Credit application review"}</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-ink-soft">Review submitted organisation credit requests. Decisions and review notes are saved to the application record and audit trail.</p></div><div className="flex gap-2">{isReviewPage ? <Button variant="outline" onClick={() => navigate("/finance/approvals")} className="border-line bg-paper text-ink">Back to applications</Button> : <><Button variant="outline" onClick={exportCsv} disabled={!filtered.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Export CSV</Button><Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh credit applications" className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button></>}</div></div>
			{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" disabled={loading} onClick={() => void load()}>{loading ? "Retrying…" : "Retry"}</Button></div>}
			{isReviewPage ? <section className="mx-auto w-full max-w-3xl space-y-4 rounded-xl bg-paper p-5 ring-1 ring-line sm:p-7">{loading ? <p className="py-8 text-center text-sm text-ink-soft">Loading application…</p> : selected ? <><div><p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">Credit application · {statusName(selected.status)}</p><h3 className="mt-1 font-display text-xl font-bold text-ink">{selected.customer}</h3><p className="mt-1 font-mono text-[10px] text-ink-soft">{selected.id} · Submitted {date(selected.created_at)}</p></div><div className="grid gap-3 sm:grid-cols-2"><Detail label="Tier" value={selected.tier || "—"} /><Detail label="Requested limit" value={money(selected.requested_limit)} /><Detail label="Monthly spend" value={selected.average_monthly_spend === null ? "—" : money(selected.average_monthly_spend)} /><Detail label="Bank" value={selected.bank_name} /><Detail label="Bank contact" value={selected.bank_contact || "—"} /><Detail label="Reviewed" value={date(selected.reviewed_at)} /></div><div className="rounded-lg bg-sand p-4 text-sm"><p className="font-semibold text-ink">Trade reference 1</p><p className="mt-1 whitespace-pre-wrap text-ink-soft">{selected.trade_reference_1}</p>{selected.trade_reference_2 && <><p className="mt-3 font-semibold text-ink">Trade reference 2</p><p className="mt-1 whitespace-pre-wrap text-ink-soft">{selected.trade_reference_2}</p></>}{selected.notes && <><p className="mt-3 font-semibold text-ink">Applicant notes</p><p className="mt-1 whitespace-pre-wrap text-ink-soft">{selected.notes}</p></>}</div>{["PENDING_REVIEW", "UNDER_REVIEW", "CHANGES_REQUESTED"].includes(selected.status) ? <form onSubmit={submitDecision} className="space-y-3 border-t border-line pt-4"><label className="block text-xs font-semibold text-ink-soft">Decision<select required value={decision} onChange={(event) => setDecision(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="">Select a decision</option><option value="APPROVED">Approve requested limit</option><option value="CHANGES_REQUESTED">Request changes</option><option value="REJECTED">Reject application</option></select></label><label className="block text-xs font-semibold text-ink-soft">Review notes<textarea required maxLength={2000} value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} className="mt-1.5 min-h-24 w-full rounded-md border border-line bg-sand px-3 py-2 text-sm text-ink" /></label><div className="flex justify-end"><Button type="submit" disabled={saving || !decision || !reviewNotes.trim()} className="bg-orange text-white hover:bg-orange-deep">{saving ? "Saving…" : "Save decision"}</Button></div></form> : selected.review_notes && <div className="rounded-lg border border-line p-4 text-sm"><p className="font-semibold text-ink">Review notes</p><p className="mt-1 whitespace-pre-wrap text-ink-soft">{selected.review_notes}</p>{selected.status === "APPROVED" && <p className="mt-3 font-semibold text-teal-deep">Approved facility: {money(selected.requested_limit)}</p>}</div>}</> : <p className="py-8 text-center text-sm text-ink-soft">This credit application could not be found.</p>}</section> : <><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Applications" value={loading ? "…" : String(applications.length)} detail="All recorded credit requests" tone="info" icon={Check} /><Metric label="Awaiting decision" value={loading ? "…" : String(pending.length)} detail="Pending, under review, or changes requested" tone={pending.length ? "warning" : "success"} icon={Clock3} /><Metric label="Requested limit" value={loading ? "…" : money(requestedValue)} detail="Total across pending applications" tone="warning" icon={ShieldAlert} /><Metric label="Approved" value={loading ? "…" : String(approved.length)} detail="Applications with an approved facility" tone="success" icon={Check} /></div><section className="rounded-xl bg-paper ring-1 ring-line"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search organisation, tier, or status..." className="h-10 border-line bg-sand pl-9 text-sm" /></div><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-line bg-paper px-3 text-xs text-ink"><option value="ALL">All statuses</option>{["PENDING_REVIEW", "UNDER_REVIEW", "CHANGES_REQUESTED", "APPROVED", "REJECTED"].map((status) => <option key={status} value={status}>{statusName(status)}</option>)}</select></div><div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3 font-medium">Organisation</th><th className="px-4 py-3 font-medium">Tier</th><th className="px-4 py-3 font-medium">Requested limit</th><th className="px-4 py-3 font-medium">Monthly spend</th><th className="px-4 py-3 font-medium">Submitted</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3" /></tr></thead><tbody className="divide-y divide-line">{filtered.map((application) => <tr key={application.id} className="hover:bg-sand/50"><td className="px-4 py-3"><p className="font-medium text-ink">{application.customer}</p><p className="mt-1 font-mono text-[10px] text-ink-soft">{application.id}</p></td><td className="px-4 py-3 text-xs text-ink-soft">{application.tier || "—"}</td><td className="px-4 py-3 font-mono text-xs font-semibold text-ink">{money(application.requested_limit)}</td><td className="px-4 py-3 font-mono text-xs text-ink">{application.average_monthly_spend === null ? "—" : money(application.average_monthly_spend)}</td><td className="px-4 py-3 text-xs text-ink-soft">{date(application.created_at)}</td><td className="px-4 py-3"><StatusBadge label={statusName(application.status)} tone={statusTone(statusName(application.status))} /></td><td className="px-4 py-3 text-right"><Link to={`/finance/approvals/${encodeURIComponent(application.id)}`} className="inline-flex h-8 items-center rounded-md px-3 text-xs font-semibold text-orange-deep hover:bg-orange/10">Review</Link></td></tr>)}</tbody></table></div>{loading && <p className="p-10 text-center text-sm text-ink-soft">Loading credit applications…</p>}{!loading && !error && !filtered.length && <p className="p-10 text-center text-sm text-ink-soft">No credit applications match this filter.</p>}<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">Showing {filtered.length} of {applications.length} submitted applications</div></section></>}
		</AppShell>
	);
}

function Detail({ label, value }: { label: string; value: string }) { return <div className="rounded-md bg-sand/50 p-3"><p className="text-[10px] uppercase tracking-wide text-ink-soft">{label}</p><p className="mt-1 text-sm font-medium text-ink">{value}</p></div>; }
