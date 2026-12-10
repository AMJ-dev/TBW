import { useCallback, useEffect, useState } from "react";
import { Link } from "@/components/router-link";
import { ArrowRight, CreditCard, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { http, type Resp } from "@/lib/httpClient";

type Facility = {
	status: string;
	tier: string | null;
	limit: number;
	exposure: number;
	available: number;
	utilisation: number;
	payment_terms: string | null;
	reviewed_at: string | null;
};
type Application = {
	id: string;
	tier_name: string | null;
	requested_limit: number;
	status: string;
	created_at: string;
	reviewed_at: string | null;
	review_notes: string | null;
	payment_terms: string | null;
};
type Invoice = {
	id: string;
	invoice_number: string;
	description: string | null;
	amount: number;
	paid_amount: number;
	balance: number;
	due_at: string;
	display_status: string;
	currency: string;
};
type CreditPayload = { facility?: Facility; applications?: Application[] };
type LedgerPayload = { invoices?: Invoice[] };
const money = (value: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(value);
const date = (value?: string | null) => {
	if (!value) return "—";
	const parsed = new Date(value.includes("T") ? value : `${value.slice(0, 10)}T00:00:00`);
	return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" });
};

export default function PortalCreditPage() {
	const [facility, setFacility] = useState<Facility | null>(null);
	const [applications, setApplications] = useState<Application[]>([]);
	const [invoices, setInvoices] = useState<Invoice[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const [creditResponse, ledgerResponse] = await Promise.all([
				http.get("/portal/credit/"),
				http.get("/portal/finance/"),
			]);
			const creditResult = creditResponse.data as Resp;
			const ledgerResult = ledgerResponse.data as Resp;
			if (creditResult.error || ledgerResult.error) throw new Error("Could not load your credit profile and invoice ledger.");
			const credit = (creditResult.code ?? {}) as CreditPayload;
			const ledger = (ledgerResult.code ?? {}) as LedgerPayload;
			setFacility(credit.facility ?? null);
			setApplications(Array.isArray(credit.applications) ? credit.applications : []);
			setInvoices(Array.isArray(ledger.invoices) ? ledger.invoices : []);
		} catch (reason) {
			setFacility(null);
			setApplications([]);
			setInvoices([]);
			setError(reason instanceof Error ? reason.message : "Could not load your credit profile.");
		} finally { setLoading(false); }
	}, []);

	useEffect(() => { void load(); }, [load]);

	const outstanding = invoices.filter((invoice) => invoice.display_status !== "Void").reduce((sum, invoice) => sum + Math.max(0, invoice.balance), 0);
	const overdue = invoices.filter((invoice) => invoice.display_status === "Overdue" && invoice.balance > 0);
	const pendingApplication = applications.some((application) => ["PENDING_REVIEW", "UNDER_REVIEW", "CHANGES_REQUESTED"].includes(application.status));
	const openInvoices = invoices.filter((invoice) => invoice.display_status !== "Void" && invoice.balance > 0).slice(0, 8);

	return (
		<AppShell title="Credit management" eyebrow="Organisation finance">
			<WorkspacePageHeader
				eyebrow="Credit management · Live finance records"
				title="Credit facility & account standing"
				detail="View approved facility terms, current invoice exposure, and the decision history for your organisation’s applications."
				actions={<>
					<Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh credit profile" className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button>
					{!pendingApplication && <Link to="/portal/credit/apply"><Button className="bg-orange text-white hover:bg-orange-deep"><CreditCard className="size-4" /> Apply for credit</Button></Link>}
				</>}
			/>

			{error && <div role="alert" className="rounded-xl border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}

			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<Metric label="Approved credit limit" value={loading ? "…" : money(facility?.limit ?? 0)} detail={facility?.tier ?? "No approved facility"} tone="info" icon={ShieldCheck} />
				<Metric label="Invoice exposure" value={loading ? "…" : money(outstanding)} detail="Outstanding issued invoices" tone="warning" icon={Wallet} />
				<Metric label="Available facility" value={loading ? "…" : money(facility?.available ?? 0)} detail={facility?.payment_terms ? `Terms · ${facility.payment_terms}` : "Based on approved limit less exposure"} tone="success" icon={CreditCard} />
				<Metric label="Overdue invoices" value={loading ? "…" : overdue.length.toLocaleString()} detail={money(overdue.reduce((sum, invoice) => sum + invoice.balance, 0))} tone={overdue.length ? "critical" : "success"} icon={Wallet} />
			</div>

			{facility?.limit ? <section className="rounded-2xl bg-gradient-to-br from-slate to-ink p-6 text-sand shadow-[0_16px_36px_rgba(20,25,28,0.14)]">
				<div className="flex flex-wrap items-start justify-between gap-4"><div><p className="font-mono text-[9px] uppercase tracking-[0.18em] text-sand/60">Approved facility · {facility.tier || "Credit account"}</p><p className="mt-2 font-display text-3xl font-bold">{money(facility.available)} <span className="text-sm font-medium text-sand/60">available</span></p><p className="mt-1 text-xs text-sand/65">{money(facility.exposure)} exposure of {money(facility.limit)}</p></div><StatusBadge label={facility.status.replaceAll("_", " ")} tone={statusTone(facility.status)} /></div>
				<div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-orange transition-all" style={{ width: `${Math.min(100, Math.max(0, facility.utilisation))}%` }} /></div>
				<div className="mt-2 flex justify-between font-mono text-[10px] text-sand/55"><span>0% utilised</span><span>{Math.min(100, Math.max(0, facility.utilisation)).toFixed(1)}% utilised</span></div>
			</section> : !loading && <section className="flex flex-col gap-3 rounded-2xl border border-line bg-paper p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-display text-base font-bold text-ink">No approved credit facility</p><p className="mt-1 text-sm text-ink-soft">{pendingApplication ? "Your latest application is awaiting a decision." : "You can submit an application for review by the finance team."}</p></div>{!pendingApplication && <Link to="/portal/credit/apply"><Button className="bg-orange text-white hover:bg-orange-deep">Start application <ArrowRight className="size-4" /></Button></Link>}</section>}

			<div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
				<section className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line shadow-[0_10px_32px_rgba(39,34,27,0.04)]">
					<div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5"><div><h3 className="font-display text-lg font-bold text-ink">Outstanding invoices</h3><p className="mt-1 text-xs text-ink-soft">Current records from your invoice ledger</p></div><Link to="/portal/invoices" className="text-xs font-semibold text-orange-deep hover:underline">All invoices <ArrowRight className="inline size-3.5" /></Link></div>
					{loading ? <p className="p-8 text-center text-sm text-ink-soft">Loading invoice ledger…</p> : openInvoices.length ? <div className="divide-y divide-line">{openInvoices.map((invoice) => <div key={invoice.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="font-mono text-xs font-semibold text-orange-deep">{invoice.invoice_number}</p><p className="mt-1 max-w-xl truncate text-xs text-ink-soft">{invoice.description || "Terminal charge"} · Due {date(invoice.due_at)}</p></div><div className="flex items-center gap-3"><StatusBadge label={invoice.display_status} tone={statusTone(invoice.display_status)} /><p className="font-mono text-sm font-bold text-ink">{money(invoice.balance, invoice.currency)}</p></div></div>)}</div> : <p className="p-8 text-center text-sm text-ink-soft">No outstanding invoices were returned.</p>}
					<div className="border-t border-line bg-sand/45 px-5 py-3"><Link to="/portal/payments" className="inline-flex items-center gap-2 text-xs font-semibold text-orange-deep">Submit a remittance <ArrowRight className="size-3.5" /></Link></div>
				</section>

				<section className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line shadow-[0_10px_32px_rgba(39,34,27,0.04)]">
					<div className="border-b border-line p-5"><h3 className="font-display text-lg font-bold text-ink">Credit applications</h3><p className="mt-1 text-xs text-ink-soft">Recorded application and review outcomes</p></div>
					{loading ? <p className="p-8 text-center text-sm text-ink-soft">Loading application history…</p> : applications.length ? <div className="divide-y divide-line">{applications.map((application) => <article key={application.id} className="p-5"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold text-ink">{application.tier_name || "Credit application"}</p><p className="mt-1 text-xs text-ink-soft">Requested {money(application.requested_limit)} · Submitted {date(application.created_at)}</p></div><StatusBadge label={application.status.replaceAll("_", " ")} tone={statusTone(application.status)} /></div>{application.payment_terms && <p className="mt-2 text-xs text-ink-soft">Requested terms · {application.payment_terms}</p>}{application.review_notes && <p className="mt-3 rounded-lg bg-sand p-3 text-xs leading-5 text-ink-soft">Review note: {application.review_notes}</p>}</article>)}</div> : <p className="p-8 text-center text-sm text-ink-soft">No credit applications have been submitted.</p>}
				</section>
			</div>
		</AppShell>
	);
}
