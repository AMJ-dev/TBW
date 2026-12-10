import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Building2, Download, RefreshCw, Search, ShieldCheck, Wallet } from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell, Metric, StatusBadge, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type CustomerCredit = {
	id: string;
	customer: string;
	tier: string;
	limit: number;
	exposure: number;
	available: number;
	utilisation: number;
	payment_terms: string;
	oldest_overdue: string | null;
	status: string;
	application_status: string | null;
	application_date: string | null;
	last_reviewed: string | null;
	notes: string;
};
type CreditPayload = { customers?: CustomerCredit[] };
const money = (amount: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(amount);
const date = (value: string | null) => { if (!value) return "—"; const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" }); };

export default function FinanceCreditPage() {
	const [customers, setCustomers] = useState<CustomerCredit[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [query, setQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [selected, setSelected] = useState<CustomerCredit | null>(null);

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/finance/credit/");
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not load credit exposure.");
			const payload = (result.code ?? {}) as CreditPayload;
			setCustomers(Array.isArray(payload.customers) ? payload.customers : []);
		} catch (reason) {
			setCustomers([]);
			setError(reason instanceof Error ? reason.message : "Could not load credit exposure.");
		} finally { setLoading(false); }
	}, []);
	useEffect(() => { void load(); }, [load]);

	const filtered = useMemo(() => {
		const search = query.trim().toLowerCase();
		return customers.filter((customer) => `${customer.customer} ${customer.tier} ${customer.status}`.toLowerCase().includes(search) && (statusFilter === "ALL" || customer.status === statusFilter));
	}, [customers, query, statusFilter]);
	const exposure = customers.reduce((sum, customer) => sum + customer.exposure, 0);
	const approvedLimits = customers.reduce((sum, customer) => sum + customer.limit, 0);
	const pending = customers.filter((customer) => customer.status === "Application pending").length;
	const attention = customers.filter((customer) => customer.status === "At limit" || customer.status === "Approaching limit").length;

	const exportCsv = () => {
		const columns = ["Organisation", "Tier", "Approved limit", "Exposure", "Available", "Utilisation %", "Payment terms", "Oldest overdue", "Status"];
		const rows = filtered.map((customer) => [customer.customer, customer.tier, customer.limit, customer.exposure, customer.available, customer.utilisation, customer.payment_terms, customer.oldest_overdue, customer.status]);
		const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `trinu-credit-exposure-${new Date().toLocaleDateString("en-CA")}.csv`; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	return (
		<AppShell title="Credit Management" eyebrow="Finance · Credit exposure">
			<div className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Finance workspace · Credit accounts</p><h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Customer exposure & facilities</h2><p className="mt-2 max-w-3xl text-sm leading-6 text-ink-soft">Credit exposure is the unpaid balance of issued Naira invoices, which reduces an approved facility until payment is reconciled. Approved limits come from reviewed credit applications; unapproved requests do not create a facility.</p></div><div className="flex gap-2"><Link to="/finance/approvals"><Button variant="outline" className="border-line bg-paper text-ink">Review applications <ArrowRight className="size-4" /></Button></Link><Button variant="outline" onClick={exportCsv} disabled={!filtered.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Export CSV</Button><Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh credit exposure" className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button></div></div>
			{error && <div role="alert" className="rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}
			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Approved credit limits" value={loading ? "…" : money(approvedLimits)} detail="From approved applications" tone="info" icon={ShieldCheck} /><Metric label="Outstanding exposure" value={loading ? "…" : money(exposure)} detail="Unpaid issued NGN invoices" tone="warning" icon={Wallet} /><Metric label="At or near limit" value={loading ? "…" : String(attention)} detail="Accounts over 85% utilisation" tone={attention ? "critical" : "success"} icon={AlertTriangle} /><Metric label="Applications pending" value={loading ? "…" : String(pending)} detail="Awaiting finance review" tone={pending ? "warning" : "success"} icon={Building2} /></div>
			<section className="rounded-xl bg-paper ring-1 ring-line"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search organisation or facility..." className="h-10 border-line bg-sand pl-9 text-sm" /></div><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-line bg-paper px-3 text-xs text-ink"><option value="ALL">All account states</option>{["Healthy", "Approaching limit", "At limit", "Application pending", "Inactive"].map((status) => <option key={status}>{status}</option>)}</select></div>
				<div className="overflow-x-auto"><table className="w-full min-w-[940px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3 font-medium">Organisation</th><th className="px-4 py-3 font-medium">Tier</th><th className="px-4 py-3 font-medium">Approved limit</th><th className="px-4 py-3 font-medium">Exposure</th><th className="px-4 py-3 font-medium">Available</th><th className="px-4 py-3 font-medium">Utilisation</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3" /></tr></thead><tbody className="divide-y divide-line">{filtered.map((customer) => <tr key={customer.id} className="hover:bg-sand/50"><td className="px-4 py-3 font-medium text-ink">{customer.customer}</td><td className="px-4 py-3 text-xs text-ink-soft">{customer.tier}</td><td className="px-4 py-3 font-mono text-xs text-ink">{money(customer.limit)}</td><td className="px-4 py-3 font-mono text-xs text-ink">{money(customer.exposure)}</td><td className="px-4 py-3 font-mono text-xs text-ink">{money(customer.available)}</td><td className="px-4 py-3"><div className="flex items-center gap-2"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-sand"><div className={`h-full ${customer.utilisation >= 85 ? "bg-coral" : "bg-orange"}`} style={{ width: `${Math.min(100, customer.utilisation)}%` }} /></div><span className="font-mono text-[10px] text-ink-soft">{customer.utilisation}%</span></div></td><td className="px-4 py-3"><StatusBadge label={customer.status} tone={statusTone(customer.status)} /></td><td className="px-4 py-3 text-right"><Button variant="ghost" size="sm" onClick={() => setSelected(customer)}>Details <ArrowRight className="ml-1 size-3.5" /></Button></td></tr>)}</tbody></table></div>
				{loading && <p className="p-10 text-center text-sm text-ink-soft">Loading credit exposure…</p>}{!loading && !error && !filtered.length && <p className="p-10 text-center text-sm text-ink-soft">No credit accounts match this filter.</p>}<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">Showing {filtered.length} of {customers.length} verified customer organisations</div>
			</section>
			{selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(event) => event.target === event.currentTarget && setSelected(null)}><div role="dialog" aria-modal="true" aria-labelledby="credit-detail-title" className="w-full max-w-lg rounded-xl bg-paper p-6 shadow-2xl ring-1 ring-line"><div className="flex items-start justify-between"><div><p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">Credit account</p><h3 id="credit-detail-title" className="mt-1 font-display text-xl font-bold text-ink">{selected.customer}</h3></div><Button variant="ghost" size="sm" onClick={() => setSelected(null)}>Close</Button></div><div className="mt-5 space-y-3 text-sm"><Detail label="Status" value={selected.status} /><Detail label="Tier" value={selected.tier} /><Detail label="Approved limit" value={money(selected.limit)} /><Detail label="Current exposure" value={money(selected.exposure)} /><Detail label="Available" value={money(selected.available)} /><Detail label="Utilisation" value={`${selected.utilisation}%`} /><Detail label="Payment terms" value={selected.payment_terms} /><Detail label="Oldest overdue invoice" value={date(selected.oldest_overdue)} /><Detail label="Credit application" value={selected.application_status || "None submitted"} /><Detail label="Application submitted" value={date(selected.application_date)} />{selected.notes && <Detail label="Review note" value={selected.notes} />}</div><Link to="/finance/approvals" className="mt-5 inline-flex text-xs font-semibold text-orange-deep hover:underline">Open credit application review →</Link></div></div>}
		</AppShell>
	);
}

function Detail({ label, value }: { label: string; value: string }) { return <div className="flex justify-between gap-4 border-b border-line pb-2"><span className="text-ink-soft">{label}</span><span className="max-w-[65%] text-right font-medium text-ink">{value}</span></div>; }
