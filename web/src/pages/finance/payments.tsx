import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowRight, Check, Clock3, CreditCard, Download, Plus, Search, Wallet } from "lucide-react";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Link } from "@/components/router-link";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type PaymentStatus = "PENDING" | "UNALLOCATED" | "RECONCILED" | "FAILED";
type Payment = { id: string; payment_reference: string; receipt_number: string; organisation_id: string; customer: string; invoice_id?: string | null; invoice_number?: string | null; credit_application_id?: string | null; credit_tier_name?: string | null; amount: number; currency: string; method: string; bank_reference?: string | null; proof_available?: boolean; status: PaymentStatus; received_at: string };
type Organisation = { id: string; name: string };
type InvoiceOption = { id: string; invoice_number: string; organisation_id: string; customer: string; balance: number; currency: string };
type Payload = { payments?: Payment[]; organisations?: Organisation[]; invoices?: InvoiceOption[] };
const money = (amount: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(amount);
const localDateTime = () => { const date = new Date(); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 16); };

export default function FinancePaymentsRoute() {
	const location = useLocation();
	const navigate = useNavigate();
	const isRecordPage = location.pathname.endsWith("/new");
	const [payments, setPayments] = useState<Payment[]>([]);
	const [organisations, setOrganisations] = useState<Organisation[]>([]);
	const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [query, setQuery] = useState("");
	const [filter, setFilter] = useState("ALL");
	const [saving, setSaving] = useState(false);
	const [customerId, setCustomerId] = useState("");
	const [invoiceId, setInvoiceId] = useState("");
	const [amount, setAmount] = useState("");
	const [bankReference, setBankReference] = useState("");
	const [proofFile, setProofFile] = useState<File | null>(null);
	const [receivedAt, setReceivedAt] = useState(localDateTime);
	const [invoiceChoices, setInvoiceChoices] = useState<Record<string, string>>({});
	const [updating, setUpdating] = useState<string | null>(null);

	const load = async () => {
		setLoading(true); setError("");
		try {
			const response = await http.get("/finance/payments/"); const body = response.data as Resp;
			if (body.error) throw new Error(typeof body.data === "string" ? body.data : "Could not load payments.");
			const data = (body.code ?? {}) as Payload;
			setPayments(Array.isArray(data.payments) ? data.payments : []);
			setOrganisations(Array.isArray(data.organisations) ? data.organisations : []);
			setInvoices(Array.isArray(data.invoices) ? data.invoices : []);
		} catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load payments."); }
		finally { setLoading(false); }
	};
	useEffect(() => { void load(); }, []);

	const filtered = useMemo(() => payments.filter((item) => {
		const text = `${item.payment_reference} ${item.receipt_number} ${item.customer} ${item.invoice_number ?? ""} ${item.credit_tier_name ?? ""} ${item.credit_application_id ?? ""} ${item.bank_reference ?? ""}`.toLowerCase();
		return text.includes(query.trim().toLowerCase()) && (filter === "ALL" || item.status === filter);
	}), [payments, query, filter]);
	const collected = payments.filter((item) => item.status === "RECONCILED").reduce((sum, item) => sum + item.amount, 0);
	const pending = payments.filter((item) => item.status === "PENDING").reduce((sum, item) => sum + item.amount, 0);
	const unallocated = payments.filter((item) => item.status === "UNALLOCATED").reduce((sum, item) => sum + item.amount, 0);

	const record = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault(); setSaving(true);
		if (!proofFile) { toast.error("Upload proof of payment for this bank transfer."); setSaving(false); return; }
		const data = new FormData(); data.set("organisation_id", customerId); data.set("invoice_id", invoiceId); data.set("amount", amount); data.set("method", "BANK_TRANSFER"); data.set("bank_reference", bankReference.trim()); data.set("received_at", receivedAt); data.set("proof_of_payment", proofFile);
		try {
			const response = await http.post("/finance/payments/", data); const body = response.data as Resp;
			if (body.error) throw new Error(typeof body.data === "string" ? body.data : "Could not record this payment.");
			const result = body.code as { receipt_number?: string } | null;
			toast.success(`Payment recorded${result?.receipt_number ? ` · ${result.receipt_number}` : ""}.`);
			setCustomerId(""); setInvoiceId(""); setAmount(""); setBankReference(""); setProofFile(null); setReceivedAt(localDateTime()); navigate("/finance/payments"); await load();
		} catch (reason) { toast.error(reason instanceof Error ? reason.message : "Could not record this payment."); }
		finally { setSaving(false); }
	};

	const decide = async (payment: Payment, decision: "RECONCILED" | "UNALLOCATED" | "FAILED") => {
		const match = invoiceChoices[payment.id] || payment.invoice_id || "";
		if (decision === "RECONCILED" && !payment.credit_application_id && !match) { toast.error("Choose an invoice before reconciling this receipt."); return; }
		setUpdating(payment.id);
		const data = new FormData(); data.set("id", payment.id); data.set("decision", decision); data.set("invoice_id", decision === "RECONCILED" && !payment.credit_application_id ? match : "");
		try {
			const response = await http.post("/finance/payments/reconcile/", data); const body = response.data as Resp;
			if (body.error) throw new Error(typeof body.data === "string" ? body.data : "Could not update reconciliation.");
			toast.success(`Receipt ${payment.receipt_number} updated.`); await load();
		} catch (reason) { toast.error(reason instanceof Error ? reason.message : "Could not update reconciliation."); }
		finally { setUpdating(null); }
	};

	const exportCsv = () => {
		const columns = ["Payment", "Receipt", "Customer", "Invoice / credit application", "Amount", "Method", "Bank reference", "Received", "Status"];
		const rows = filtered.map((item) => [item.payment_reference, item.receipt_number, item.customer, item.credit_application_id ? `${item.credit_tier_name || "Credit application"} · ${item.credit_application_id}` : item.invoice_number, item.amount, item.method, item.bank_reference, item.received_at, item.status]);
		const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "trinu-payments.csv"; link.click(); URL.revokeObjectURL(url);
	};

	const customerInvoices = invoices.filter((invoice) => invoice.organisation_id === customerId);
	const closeRecordPage = () => navigate("/finance/payments");
	const recordForm = <form onSubmit={record} className="space-y-4"><label className="block text-xs font-semibold text-ink-soft">Customer<select required value={customerId} onChange={(event) => { setCustomerId(event.target.value); setInvoiceId(""); }} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="">Select a verified organisation</option>{organisations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="block text-xs font-semibold text-ink-soft">Invoice match (optional)<select value={invoiceId} onChange={(event) => setInvoiceId(event.target.value)} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="">Leave unallocated</option>{customerInvoices.map((item) => <option key={item.id} value={item.id}>{item.invoice_number} · balance {money(item.balance)}</option>)}</select></label><div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-ink-soft">Amount<Input required min="0.01" step="0.01" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1.5 border-line bg-sand text-ink" /></label><label className="block text-xs font-semibold text-ink-soft">Method<select value="BANK_TRANSFER" disabled className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="BANK_TRANSFER">Bank transfer</option></select></label></div><label className="block text-xs font-semibold text-ink-soft">Bank transfer reference <span className="text-coral">*</span><Input required maxLength={150} value={bankReference} onChange={(event) => setBankReference(event.target.value)} className="mt-1.5 border-line bg-sand text-ink" /></label><label className="block text-xs font-semibold text-ink-soft">Proof of payment <span className="text-coral">*</span><Input required type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setProofFile(event.target.files?.[0] ?? null)} className="mt-1.5 border-line bg-sand" /><span className="mt-1 block font-normal text-ink-soft">PDF, JPEG, PNG, or WebP up to 10 MB.</span></label><label className="block text-xs font-semibold text-ink-soft">Received at<Input required type="datetime-local" value={receivedAt} onChange={(event) => setReceivedAt(event.target.value)} className="mt-1.5 border-line bg-sand text-ink" /></label><p className="rounded-md bg-orange/10 p-3 text-xs leading-5 text-orange-deep">New bank transfer receipts remain pending until finance verifies the supplied proof and reconciles them.</p><div className="flex justify-end gap-2 border-t border-line pt-4"><Button type="button" variant="outline" onClick={closeRecordPage}>Cancel</Button><Button type="submit" disabled={saving || loading || !organisations.length} className="bg-orange text-white hover:bg-orange-deep">{saving ? "Saving…" : "Record payment"} <ArrowRight /></Button></div></form>;
	return <AppShell title="Payments & Receipts" eyebrow="Finance Workspace · Reconciliation">
		<WorkspacePageHeader eyebrow={isRecordPage ? "Treasury · New receipt" : "Treasury & audit control"} title={isRecordPage ? "Record an incoming payment" : "Payments & receipt reconciliation"} detail={isRecordPage ? "Record a customer payment and optionally match it to an open invoice." : "Record incoming receipts, match them to open invoices, and keep reconciliation status auditable."} actions={isRecordPage ? <Button variant="outline" onClick={closeRecordPage} className="border-line bg-paper text-ink">Back to payments</Button> : <>
			<Button variant="outline" onClick={exportCsv} disabled={!filtered.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Export ledger</Button>
			<Link to="/finance/payments/new" className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-orange px-4 text-sm font-semibold text-white hover:bg-orange-deep"><Plus className="size-4" /> Record payment</Link>
		</>} />
		{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" disabled={loading} onClick={() => void load()}>{loading ? "Retrying…" : "Retry"}</Button></div>}
		{isRecordPage ? <section className="mx-auto w-full max-w-2xl rounded-xl bg-paper p-5 ring-1 ring-line sm:p-7">{loading ? <p className="py-8 text-center text-sm text-ink-soft">Loading payment options…</p> : recordForm}</section> : <>
		<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Reconciled" value={money(collected)} detail="Matched to invoices" tone="success" icon={Wallet} /><Metric label="Awaiting reconciliation" value={money(pending)} detail={`${payments.filter((item) => item.status === "PENDING").length} allocated receipts`} tone="warning" icon={Clock3} /><Metric label="Unallocated" value={money(unallocated)} detail={`${payments.filter((item) => item.status === "UNALLOCATED").length} unmatched receipts`} tone="warning" icon={CreditCard} /><Metric label="Receipts" value={String(payments.length)} detail="All ledger records" icon={Check} /></div>
		<section className="rounded-xl bg-paper ring-1 ring-line"><div className="flex flex-wrap items-center gap-2 border-b border-line p-4"><div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search receipt, customer, invoice, reference..." className="h-10 border-line bg-sand pl-9 text-ink" /></div><select value={filter} onChange={(event) => setFilter(event.target.value)} className="h-10 rounded-md border border-line bg-paper px-3 text-xs text-ink"><option value="ALL">All statuses</option>{["PENDING", "UNALLOCATED", "RECONCILED", "FAILED"].map((status) => <option key={status}>{status}</option>)}</select><Button variant="outline" onClick={() => void load()} disabled={loading}>Refresh</Button></div>
			<div className="overflow-x-auto"><table className="w-full min-w-[1100px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3">Payment / receipt</th><th className="px-4 py-3">Customer / payment for</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Method / reference</th><th className="px-4 py-3">Received</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Reconciliation</th></tr></thead><tbody className="divide-y divide-line">{filtered.map((payment) => <tr key={payment.id} className="align-top hover:bg-sand/60"><td className="px-4 py-4"><p className="font-mono text-xs font-semibold text-orange-deep">{payment.payment_reference}</p><p className="mt-1 font-mono text-[10px] text-ink-soft">{payment.receipt_number}</p>{payment.proof_available && <a className="mt-2 inline-flex text-xs font-semibold text-orange-deep underline" href={"/api/finance/payments/proof/" + payment.id + "/"} target="_blank" rel="noreferrer">View transfer proof</a>}</td><td className="px-4 py-4"><p className="font-medium text-ink">{payment.customer}</p><p className="mt-1 font-mono text-[10px] text-ink-soft">{payment.credit_application_id ? `${payment.credit_tier_name || "Credit application"} · ${payment.credit_application_id}` : payment.invoice_number || "No invoice match"}</p></td><td className="px-4 py-4 font-mono text-xs font-bold text-ink">{money(payment.amount)}</td><td className="px-4 py-4 text-xs text-ink-soft">{payment.method.replaceAll("_", " ")}<p className="mt-1 font-mono text-[10px]">{payment.bank_reference || "—"}</p></td><td className="px-4 py-4 text-xs text-ink-soft">{new Date(payment.received_at).toLocaleString()}</td><td className="px-4 py-4"><StatusBadge label={payment.status} tone={statusTone(payment.status)} /></td><td className="min-w-56 px-4 py-4">{["PENDING", "UNALLOCATED"].includes(payment.status) ? payment.method === "CARD" ? <span className="text-xs text-ink-soft">Awaiting automatic Flutterwave verification</span> : <div className="flex flex-col gap-2">{payment.credit_application_id ? <p className="rounded-md bg-sand p-2 text-xs text-ink-soft">Credit application · {payment.credit_tier_name || "Approved facility"}</p> : <select aria-label={`Invoice match for ${payment.receipt_number}`} disabled={!!payment.invoice_id} value={invoiceChoices[payment.id] ?? payment.invoice_id ?? ""} onChange={(event) => setInvoiceChoices((current) => ({ ...current, [payment.id]: event.target.value }))} className="h-9 rounded-md border border-line bg-paper px-2 text-xs"><option value="">Choose open invoice</option>{invoices.filter((item) => item.organisation_id === payment.organisation_id).map((item) => <option key={item.id} value={item.id}>{item.invoice_number} · {money(item.balance)}</option>)}</select>}<div className="flex gap-2"><Button size="sm" disabled={updating === payment.id || !payment.proof_available || (!payment.credit_application_id && !payment.invoice_id && !invoiceChoices[payment.id])} onClick={() => void decide(payment, "RECONCILED")} className="h-8 bg-teal text-white hover:bg-teal-deep">Reconcile</Button><Button size="sm" variant="outline" disabled={updating === payment.id} onClick={() => void decide(payment, "FAILED")} className="h-8">Mark failed</Button></div></div> : <span className="text-xs text-ink-soft">No action required</span>}</td></tr>)}</tbody></table></div>
			{loading && <div className="p-10 text-center text-sm text-ink-soft">Loading payment records…</div>}{!loading && !filtered.length && !error && <div className="p-10 text-center text-sm text-ink-soft">No payments match your filters.</div>}<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">Showing {filtered.length} of {payments.length} payment records · NGN</div>
		</section></>}
	</AppShell>;
}
