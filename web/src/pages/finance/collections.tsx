import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Banknote, Download, RefreshCw, Search } from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type Invoice = { id: string; invoice_number: string; customer: string; category: string; description: string | null; amount: number; balance: number; issued_at: string; due_at: string; display_status: string };
type InvoicePayload = { invoices?: Invoice[] };
type AgeingBucket = "Current" | "1–30 days" | "31–60 days" | "61–90 days" | "90+ days";
const buckets: AgeingBucket[] = ["Current", "1–30 days", "31–60 days", "61–90 days", "90+ days"];
const money = (amount: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(amount);
const parseDate = (value: string) => { const parts = value.slice(0, 10).split("-").map(Number); return new Date(parts[0] ?? NaN, (parts[1] ?? NaN) - 1, parts[2] ?? NaN); };
const displayDate = (value: string) => { const date = parseDate(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" }); };

export default function FinanceCollectionsRoute() {
	const [invoices, setInvoices] = useState<Invoice[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [query, setQuery] = useState("");
	const [bucketFilter, setBucketFilter] = useState<AgeingBucket | "all">("all");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/finance/invoices/");
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not load receivables.");
			const payload = (result.code ?? {}) as InvoicePayload;
			setInvoices(Array.isArray(payload.invoices) ? payload.invoices : []);
		} catch (reason) {
			setInvoices([]);
			setError(reason instanceof Error ? reason.message : "Could not load receivables.");
		} finally { setLoading(false); }
	}, []);
	useEffect(() => { void load(); }, [load]);

	const openInvoices = useMemo(() => invoices.filter((invoice) => invoice.display_status !== "Void" && invoice.balance > 0).map((invoice) => {
		const daysOverdue = Math.max(0, Math.floor((new Date().setHours(0, 0, 0, 0) - parseDate(invoice.due_at).getTime()) / 86400000));
		const bucket: AgeingBucket = daysOverdue === 0 ? "Current" : daysOverdue <= 30 ? "1–30 days" : daysOverdue <= 60 ? "31–60 days" : daysOverdue <= 90 ? "61–90 days" : "90+ days";
		return { ...invoice, daysOverdue, bucket };
	}), [invoices]);
	const filtered = useMemo(() => {
		const search = query.trim().toLowerCase();
		return openInvoices.filter((invoice) => `${invoice.customer} ${invoice.invoice_number} ${invoice.category} ${invoice.description ?? ""}`.toLowerCase().includes(search) && (bucketFilter === "all" || invoice.bucket === bucketFilter));
	}, [openInvoices, query, bucketFilter]);
	const totalOutstanding = openInvoices.reduce((sum, invoice) => sum + invoice.balance, 0);
	const overdueInvoices = openInvoices.filter((invoice) => invoice.daysOverdue > 0);
	const overdueAmount = overdueInvoices.reduce((sum, invoice) => sum + invoice.balance, 0);
	const longOverdue = openInvoices.filter((invoice) => invoice.daysOverdue > 60).reduce((sum, invoice) => sum + invoice.balance, 0);
	const bucketTotals = buckets.map((bucket) => ({ bucket, amount: openInvoices.filter((invoice) => invoice.bucket === bucket).reduce((sum, invoice) => sum + invoice.balance, 0) }));
	const maxBucket = Math.max(...bucketTotals.map((item) => item.amount), 1);

	const exportCsv = () => {
		const columns = ["Customer", "Invoice", "Category", "Amount", "Outstanding", "Issued", "Due", "Days overdue", "Ageing bucket", "Status"];
		const rows = filtered.map((invoice) => [invoice.customer, invoice.invoice_number, invoice.category, invoice.amount, invoice.balance, invoice.issued_at, invoice.due_at, invoice.daysOverdue, invoice.bucket, invoice.display_status]);
		const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `trinu-receivables-${new Date().toLocaleDateString("en-CA")}.csv`; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	return (
		<AppShell title="Collections & Receivables" eyebrow="Finance · Collections">
			<WorkspacePageHeader eyebrow="Finance workspace · Receivables" title="Outstanding invoice ageing" detail="Ageing is calculated from open invoice balances and due dates. Reminders and dunning stages are not recorded unless sent through a connected communications service." actions={<>
				<Button variant="outline" onClick={exportCsv} disabled={!filtered.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Export ageing</Button>
				<Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh receivables" className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button>
				<Link to="/finance/reconciliation"><Button variant="outline" className="border-line bg-paper text-ink">Reconciliation <ArrowRight className="size-4" /></Button></Link>
			</>} />
			{error && <div role="alert" className="rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}
			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Outstanding receivables" value={loading ? "…" : money(totalOutstanding)} detail={`${openInvoices.length} open invoices`} tone="warning" icon={Banknote} /><Metric label="Past due" value={loading ? "…" : money(overdueAmount)} detail={`${overdueInvoices.length} overdue invoices`} tone={overdueInvoices.length ? "critical" : "success"} icon={AlertTriangle} /><Metric label="Over 60 days" value={loading ? "…" : money(longOverdue)} detail="Requires follow-up review" tone={longOverdue ? "critical" : "success"} icon={AlertTriangle} /><Metric label="Customer accounts" value={loading ? "…" : String(new Set(openInvoices.map((invoice) => invoice.customer)).size)} detail="With an outstanding balance" icon={Banknote} /></div>
			<section className="rounded-xl bg-paper p-5 ring-1 ring-line"><h3 className="font-display text-sm font-bold text-ink">Ageing by due date</h3><div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{bucketTotals.map(({ bucket, amount }) => <Button unstyled key={bucket} type="button" onClick={() => setBucketFilter(bucketFilter === bucket ? "all" : bucket)} aria-pressed={bucketFilter === bucket} className={`rounded-lg p-3 text-left ring-1 ${bucketFilter === bucket ? "bg-orange/5 ring-orange/40" : "bg-sand/50 ring-line"}`}><p className="text-xs font-semibold text-ink">{bucket}</p><p className="mt-2 font-mono text-sm font-bold text-ink">{money(amount)}</p><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper"><div className="h-full rounded-full bg-orange" style={{ width: `${amount / maxBucket * 100}%` }} /></div></Button>)}</div></section>
			<section className="rounded-xl bg-paper ring-1 ring-line"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer, invoice, or charge..." className="h-10 border-line bg-sand pl-9 text-sm" /></div><select value={bucketFilter} onChange={(event) => setBucketFilter(event.target.value as AgeingBucket | "all")} className="h-10 rounded-md border border-line bg-paper px-3 text-xs text-ink"><option value="all">All ageing buckets</option>{buckets.map((bucket) => <option key={bucket}>{bucket}</option>)}</select></div>
				<div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3 font-medium">Customer / invoice</th><th className="px-4 py-3 font-medium">Charge</th><th className="px-4 py-3 font-medium">Issued</th><th className="px-4 py-3 font-medium">Due</th><th className="px-4 py-3 font-medium">Days past due</th><th className="px-4 py-3 font-medium">Outstanding</th><th className="px-4 py-3 font-medium">Status</th></tr></thead><tbody className="divide-y divide-line">{filtered.map((invoice) => <tr key={invoice.id} className="hover:bg-sand/50"><td className="px-4 py-3"><p className="font-medium text-ink">{invoice.customer}</p><p className="mt-1 font-mono text-[10px] text-orange-deep">{invoice.invoice_number}</p></td><td className="px-4 py-3 text-xs text-ink-soft">{invoice.category}</td><td className="px-4 py-3 text-xs text-ink-soft">{displayDate(invoice.issued_at)}</td><td className="px-4 py-3 text-xs text-ink-soft">{displayDate(invoice.due_at)}</td><td className="px-4 py-3 font-mono text-xs text-ink">{invoice.daysOverdue || "—"}</td><td className="px-4 py-3 font-mono text-xs font-semibold text-ink">{money(invoice.balance)}</td><td className="px-4 py-3"><StatusBadge label={invoice.display_status} tone={statusTone(invoice.display_status)} /></td></tr>)}</tbody></table></div>
				{loading && <p className="p-10 text-center text-sm text-ink-soft">Loading receivables…</p>}{!loading && !error && !filtered.length && <p className="p-10 text-center text-sm text-ink-soft">No open invoices match this ageing filter.</p>}<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">Showing {filtered.length} of {openInvoices.length} invoices with balances due</div>
			</section>
		</AppShell>
	);
}
