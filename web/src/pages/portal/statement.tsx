import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Download, Receipt, RefreshCw, Wallet } from "lucide-react";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { http, type Resp } from "@/lib/httpClient";

type Invoice = { id: string; invoice_number: string; category: string; description: string | null; amount: number; currency: string; issued_at: string; due_at: string; display_status: string };
type Payment = { id: string; payment_reference: string; receipt_number: string; invoice_number: string | null; amount: number; currency: string; status: string; received_at: string };
type PortalFinancePayload = { invoices?: Invoice[]; payments?: Payment[] };
type StatementEntry = { id: string; date: string; reference: string; description: string; type: "Invoice" | "Receipt" | "Pending receipt"; debit: number; credit: number; status: string; currency: string; balance: number };
type PeriodKey = "30d" | "90d" | "ytd" | "all";
const periods: { key: PeriodKey; label: string }[] = [{ key: "30d", label: "Last 30 days" }, { key: "90d", label: "Last 90 days" }, { key: "ytd", label: "Year to date" }, { key: "all", label: "All ledger entries" }];
const money = (amount: number, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
const dateValue = (value: string) => new Date(value.includes("T") ? value : value.replace(" ", "T"));
const displayDate = (value: string) => { const parsed = dateValue(value); return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" }); };
const statusName = (value: string) => ({ RECONCILED: "Reconciled", PENDING: "Pending review", UNALLOCATED: "Unallocated", FAILED: "Failed" }[value] ?? value);

export default function StatementPage() {
	const [invoices, setInvoices] = useState<Invoice[]>([]);
	const [payments, setPayments] = useState<Payment[]>([]);
	const [period, setPeriod] = useState<PeriodKey>("30d");
	const [typeFilter, setTypeFilter] = useState<"all" | StatementEntry["type"]>("all");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/portal/finance/");
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not load your statement.");
			const payload = (result.code ?? {}) as PortalFinancePayload;
			setInvoices(Array.isArray(payload.invoices) ? payload.invoices : []);
			setPayments(Array.isArray(payload.payments) ? payload.payments : []);
		} catch (reason) {
			setInvoices([]);
			setPayments([]);
			setError(reason instanceof Error ? reason.message : "Could not load your statement.");
		} finally { setLoading(false); }
	}, []);

	useEffect(() => { void load(); }, [load]);

	const allEntries = useMemo(() => {
		const entries: StatementEntry[] = [
			...invoices.filter((invoice) => invoice.display_status !== "Void").map((invoice) => ({ id: `invoice-${invoice.id}`, date: invoice.issued_at, reference: invoice.invoice_number, description: `${invoice.category}${invoice.description ? ` · ${invoice.description}` : ""}`, type: "Invoice" as const, debit: invoice.amount, credit: 0, status: invoice.display_status, currency: invoice.currency, balance: 0 })),
			...payments.map((payment) => ({ id: `payment-${payment.id}`, date: payment.received_at, reference: payment.receipt_number || payment.payment_reference, description: `${payment.invoice_number ? `Payment against ${payment.invoice_number}` : "Unallocated remittance"} · ${statusName(payment.status)}`, type: payment.status === "RECONCILED" ? "Receipt" as const : "Pending receipt" as const, debit: 0, credit: payment.status === "RECONCILED" ? payment.amount : 0, status: statusName(payment.status), currency: payment.currency, balance: 0 })),
		].sort((a, b) => dateValue(a.date).getTime() - dateValue(b.date).getTime() || a.reference.localeCompare(b.reference));
		let runningBalance = 0;
		return entries.map((entry) => {
			runningBalance += entry.debit - entry.credit;
			return { ...entry, balance: runningBalance };
		});
	}, [invoices, payments]);

	const startDate = useMemo(() => {
		const start = new Date();
		if (period === "30d") start.setDate(start.getDate() - 30);
		else if (period === "90d") start.setDate(start.getDate() - 90);
		else if (period === "ytd") start.setMonth(0, 1);
		else return null;
		start.setHours(0, 0, 0, 0);
		return start;
	}, [period]);

	const periodEntries = useMemo(() => allEntries.filter((entry) => !startDate || dateValue(entry.date) >= startDate), [allEntries, startDate]);
	const filteredEntries = useMemo(() => periodEntries.filter((entry) => typeFilter === "all" || entry.type === typeFilter), [periodEntries, typeFilter]);
	const openingBalance = startDate ? allEntries.filter((entry) => dateValue(entry.date) < startDate).reduce((balance, entry) => balance + entry.debit - entry.credit, 0) : 0;
	const debits = periodEntries.reduce((sum, entry) => sum + entry.debit, 0);
	const credits = periodEntries.reduce((sum, entry) => sum + entry.credit, 0);
	const closingBalance = openingBalance + debits - credits;
	const displayEntries = [...filteredEntries].reverse();

	const downloadStatement = () => {
		const columns = ["Date", "Reference", "Description", "Type", "Debit", "Credit", "Balance", "Status"];
		const rows = displayEntries.map((entry) => [displayDate(entry.date), entry.reference, entry.description, entry.type, entry.debit, entry.credit, entry.balance, entry.status]);
		const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = `trinu-statement-${new Date().toLocaleDateString("en-CA")}.csv`;
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	return (
		<AppShell title="Statement of account" eyebrow="Finance workspace">
			<WorkspacePageHeader eyebrow="Finance workspace · Account ledger" title="Statement of account" detail="Invoices increase the balance; only reconciled receipts reduce it. Pending remittances remain visible without changing the balance." actions={<>
				<Button variant="outline" onClick={downloadStatement} disabled={!filteredEntries.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Download CSV</Button>
				<Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh statement" className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button>
			</>} />
			{error && <div role="alert" className="rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}
			<div className="flex flex-wrap gap-2">{periods.map((item) => <Button unstyled key={item.key} type="button" onClick={() => setPeriod(item.key)} className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${period === item.key ? "bg-ink text-paper" : "bg-paper text-ink-soft ring-1 ring-line hover:text-ink"}`}>{item.label}</Button>)}</div>
			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Opening balance" value={loading ? "…" : money(openingBalance)} detail={startDate ? `Before ${displayDate(startDate.toISOString())}` : "Beginning of loaded ledger"} icon={Wallet} /><Metric label="Invoiced in period" value={loading ? "…" : money(debits)} detail={`${periodEntries.filter((entry) => entry.type === "Invoice").length} invoices`} tone="info" icon={Receipt} /><Metric label="Settled in period" value={loading ? "…" : money(credits)} detail={`${periodEntries.filter((entry) => entry.type === "Receipt").length} reconciled receipts`} tone="success" icon={Check} /><Metric label="Closing balance" value={loading ? "…" : money(closingBalance)} detail="Opening + invoices − reconciled receipts" tone={closingBalance > 0 ? "warning" : "success"} icon={Wallet} /></div>
			<section className="rounded-xl bg-paper ring-1 ring-line"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div><h3 className="font-display text-sm font-bold text-ink">Ledger entries</h3><p className="mt-1 text-xs text-ink-soft">{filteredEntries.length} entries in selected period</p></div><select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)} className="h-10 rounded-md border border-line bg-paper px-3 text-xs text-ink"><option value="all">All entry types</option><option value="Invoice">Invoices</option><option value="Receipt">Reconciled receipts</option><option value="Pending receipt">Pending remittances</option></select></div>
				<div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3 font-medium">Date</th><th className="px-4 py-3 font-medium">Reference / description</th><th className="px-4 py-3 font-medium">Type</th><th className="px-4 py-3 font-medium">Debit</th><th className="px-4 py-3 font-medium">Credit</th><th className="px-4 py-3 font-medium">Running balance</th><th className="px-4 py-3 font-medium">Status</th></tr></thead><tbody className="divide-y divide-line">{displayEntries.map((entry) => <tr key={entry.id} className="hover:bg-sand/50"><td className="px-4 py-3 text-xs text-ink-soft">{displayDate(entry.date)}</td><td className="px-4 py-3"><p className="font-mono text-xs font-semibold text-orange-deep">{entry.reference}</p><p className="mt-1 max-w-xs truncate text-xs text-ink-soft">{entry.description}</p></td><td className="px-4 py-3 text-xs text-ink">{entry.type}</td><td className="px-4 py-3 font-mono text-xs text-ink">{entry.debit ? money(entry.debit, entry.currency) : "—"}</td><td className="px-4 py-3 font-mono text-xs text-ink">{entry.credit ? money(entry.credit, entry.currency) : "—"}</td><td className="px-4 py-3 font-mono text-xs font-semibold text-ink">{money(entry.balance, entry.currency)}</td><td className="px-4 py-3"><StatusBadge label={entry.status} tone={statusTone(entry.status)} /></td></tr>)}</tbody></table></div>
				{loading && <p className="p-10 text-center text-sm text-ink-soft">Loading statement entries…</p>}{!loading && !error && !filteredEntries.length && <p className="p-10 text-center text-sm text-ink-soft">No statement entries are available for this period.</p>}
				<div className="border-t border-line px-4 py-3 text-xs text-ink-soft">Opening balance is calculated from records before the selected period. This statement reflects current ledger records.</div>
			</section>
		</AppShell>
	);
}
