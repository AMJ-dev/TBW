import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, Download, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Link } from "@/components/router-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type Payment = { id: string; payment_reference: string; receipt_number: string; organisation_id: string; customer: string; invoice_id: string | null; invoice_number: string | null; amount: number; currency: string; method: string; bank_reference: string | null; status: string; received_at: string };
type InvoiceOption = { id: string; invoice_number: string; organisation_id: string; customer: string; balance: number; currency: string };
type LedgerPayload = { payments?: Payment[]; invoices?: InvoiceOption[] };
const money = (amount: number, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
const date = (value: string) => { const parsed = new Date(value.replace(" ", "T")); return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString("en-NG", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
const statusName = (status: string) => ({ PENDING: "Pending review", UNALLOCATED: "Unallocated", RECONCILED: "Reconciled", FAILED: "Failed" }[status] ?? status);

export default function FinanceReconciliationRoute() {
	const navigate = useNavigate();
	const { id: selectedId } = useParams();
	const isReviewPage = Boolean(selectedId);
	const [payments, setPayments] = useState<Payment[]>([]);
	const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [query, setQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [decision, setDecision] = useState("RECONCILED");
	const [invoiceId, setInvoiceId] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/finance/payments/");
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not load payment reconciliation data.");
			const payload = (result.code ?? {}) as LedgerPayload;
			setPayments(Array.isArray(payload.payments) ? payload.payments : []);
			setInvoices(Array.isArray(payload.invoices) ? payload.invoices : []);
		} catch (reason) {
			setPayments([]);
			setInvoices([]);
			setError(reason instanceof Error ? reason.message : "Could not load payment reconciliation data.");
		} finally { setLoading(false); }
	}, []);
	useEffect(() => { void load(); }, [load]);
	const selected = payments.find((payment) => payment.id === selectedId) ?? null;
	useEffect(() => { setInvoiceId(selected?.invoice_id ?? ""); setDecision(selected?.status === "UNALLOCATED" ? "UNALLOCATED" : "RECONCILED"); }, [selected?.id]);

	const filtered = useMemo(() => {
		const search = query.trim().toLowerCase();
		return payments.filter((payment) => `${payment.customer} ${payment.payment_reference} ${payment.receipt_number} ${payment.invoice_number ?? ""} ${payment.bank_reference ?? ""}`.toLowerCase().includes(search) && (statusFilter === "ALL" || payment.status === statusFilter));
	}, [payments, query, statusFilter]);
	const pending = payments.filter((payment) => payment.status === "PENDING");
	const unallocated = payments.filter((payment) => payment.status === "UNALLOCATED");
	const reconciled = payments.filter((payment) => payment.status === "RECONCILED");

	const openReview = (payment: Payment) => {
		navigate(`/finance/reconciliation/${encodeURIComponent(payment.id)}`);
	};

	const saveDecision = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!selected) return;
		setSaving(true);
		setError("");
		const form = new FormData();
		form.set("id", selected.id);
		form.set("decision", decision);
		form.set("invoice_id", decision === "RECONCILED" ? invoiceId : "");
		try {
			const response = await http.post("/finance/payments/reconcile/", form);
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : typeof result.data === "string" ? result.data : "Could not update this payment.");
			navigate("/finance/reconciliation");
			await load();
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : "Could not update this payment.");
		} finally { setSaving(false); }
	};

	const exportCsv = () => {
		const columns = ["Receipt", "Payment reference", "Customer", "Invoice", "Amount", "Method", "Bank reference", "Received", "Status"];
		const rows = filtered.map((payment) => [payment.receipt_number, payment.payment_reference, payment.customer, payment.invoice_number, payment.amount, payment.method, payment.bank_reference, payment.received_at, statusName(payment.status)]);
		const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `trinu-payment-reconciliation-${new Date().toLocaleDateString("en-CA")}.csv`; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	return (
		<AppShell title="Payment Reconciliation" eyebrow="Finance · Bank settlement">
			<WorkspacePageHeader eyebrow="Finance workspace · Receipt control" title={isReviewPage ? "Review payment receipt" : "Payment reconciliation queue"} detail="Match saved remittances to open invoices, mark them unallocated, or record a failed payment. Invoice balances change only after a receipt is reconciled." actions={isReviewPage ? <Button variant="outline" onClick={() => navigate("/finance/reconciliation")} className="border-line bg-paper text-ink">Back to queue</Button> : <>
				<Button variant="outline" onClick={exportCsv} disabled={!filtered.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Export CSV</Button>
				<Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh reconciliation queue" className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button>
			</>} />
			{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" disabled={loading} onClick={() => void load()}>{loading ? "Retrying…" : "Retry"}</Button></div>}
			{isReviewPage ? <section className="mx-auto w-full max-w-3xl space-y-4 rounded-xl bg-paper p-5 ring-1 ring-line sm:p-7">{loading ? <p className="py-8 text-center text-sm text-ink-soft">Loading receipt…</p> : selected ? <><div><p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">Payment review</p><h3 className="mt-1 font-display text-xl font-bold text-ink">{selected.receipt_number}</h3></div><div className="grid gap-3 sm:grid-cols-2"><Detail label="Customer" value={selected.customer} /><Detail label="Payment reference" value={selected.payment_reference} /><Detail label="Amount" value={money(selected.amount, selected.currency)} /><Detail label="Bank reference" value={selected.bank_reference || "—"} /><Detail label="Received" value={date(selected.received_at)} /></div><form onSubmit={saveDecision} className="space-y-3 border-t border-line pt-4"><label className="block text-xs font-semibold text-ink-soft">Reconciliation outcome<select value={decision} onChange={(event) => setDecision(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="RECONCILED">Reconcile to invoice</option><option value="UNALLOCATED">Keep unallocated</option><option value="FAILED">Mark failed</option></select></label>{decision === "RECONCILED" && <label className="block text-xs font-semibold text-ink-soft">Open invoice<select required value={invoiceId} onChange={(event) => setInvoiceId(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="">Select invoice</option>{invoices.filter((invoice) => invoice.organisation_id === selected.organisation_id).map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoice_number} · {invoice.customer} · {money(invoice.balance, invoice.currency)}</option>)}</select></label>}<p className="rounded-md bg-sand p-3 text-xs leading-5 text-ink-soft">The server checks invoice ownership and remaining balance before reconciling a receipt.</p><div className="flex justify-end"><Button type="submit" disabled={saving || (decision === "RECONCILED" && !invoiceId)} className="bg-orange text-white hover:bg-orange-deep">{saving ? "Saving…" : "Save reconciliation"}</Button></div></form></> : <p className="py-8 text-center text-sm text-ink-soft">This receipt could not be found in the reconciliation queue.</p>}</section> : <><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Pending review" value={loading ? "…" : String(pending.length)} detail={money(pending.reduce((sum, payment) => sum + payment.amount, 0))} tone={pending.length ? "warning" : "success"} icon={ShieldAlert} /><Metric label="Unallocated" value={loading ? "…" : String(unallocated.length)} detail={money(unallocated.reduce((sum, payment) => sum + payment.amount, 0))} tone={unallocated.length ? "warning" : "success"} icon={ShieldAlert} /><Metric label="Reconciled" value={loading ? "…" : String(reconciled.length)} detail={money(reconciled.reduce((sum, payment) => sum + payment.amount, 0))} tone="success" icon={Check} /><Metric label="Open invoices available" value={loading ? "…" : String(invoices.length)} detail="Eligible for matching" icon={Check} /></div><section className="rounded-xl bg-paper ring-1 ring-line"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search customer, invoice, receipt, or bank reference..." className="h-10 border-line bg-sand pl-9 text-sm" /></div><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-line bg-paper px-3 text-xs text-ink"><option value="ALL">All statuses</option>{["PENDING", "UNALLOCATED", "RECONCILED", "FAILED"].map((status) => <option key={status} value={status}>{statusName(status)}</option>)}</select></div><div className="overflow-x-auto"><table className="w-full min-w-[950px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3 font-medium">Receipt / customer</th><th className="px-4 py-3 font-medium">Invoice</th><th className="px-4 py-3 font-medium">Bank reference</th><th className="px-4 py-3 font-medium">Amount</th><th className="px-4 py-3 font-medium">Received</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3" /></tr></thead><tbody className="divide-y divide-line">{filtered.map((payment) => <tr key={payment.id} className="hover:bg-sand/50"><td className="px-4 py-3"><p className="font-mono text-xs font-semibold text-orange-deep">{payment.receipt_number}</p><p className="mt-1 text-xs text-ink">{payment.customer}</p></td><td className="px-4 py-3 font-mono text-xs text-ink">{payment.invoice_number || "Unallocated"}</td><td className="px-4 py-3 font-mono text-xs text-ink-soft">{payment.bank_reference || "—"}</td><td className="px-4 py-3 font-mono text-xs font-semibold text-ink">{money(payment.amount, payment.currency)}</td><td className="px-4 py-3 text-xs text-ink-soft">{date(payment.received_at)}</td><td className="px-4 py-3"><StatusBadge label={statusName(payment.status)} tone={statusTone(statusName(payment.status))} /></td><td className="px-4 py-3 text-right">{["PENDING", "UNALLOCATED"].includes(payment.status) && <Link to={`/finance/reconciliation/${encodeURIComponent(payment.id)}`} className="inline-flex h-9 items-center rounded-md border border-line bg-paper px-3 text-xs font-medium text-ink">Review</Link>}</td></tr>)}</tbody></table></div>{loading && <p className="p-10 text-center text-sm text-ink-soft">Loading payment reconciliation…</p>}{!loading && !error && !filtered.length && <p className="p-10 text-center text-sm text-ink-soft">No receipts match this filter.</p>}<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">Showing {filtered.length} of {payments.length} payment records</div></section></>}
		</AppShell>
	);
}
function Detail({ label, value }: { label: string; value: string }) { return <div className="rounded-md bg-sand/50 p-3"><p className="text-[10px] uppercase tracking-wide text-ink-soft">{label}</p><p className="mt-1 text-sm font-medium text-ink">{value}</p></div>; }
