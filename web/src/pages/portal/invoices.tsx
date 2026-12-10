import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Download, Eye, FileCheck2, RefreshCw, Search } from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";
import { toast } from "sonner";

type CustomerInvoice = {
	id: string;
	invoice_number: string;
	category: string;
	description: string | null;
	amount: number;
	paid_amount: number;
	balance: number;
	currency: string;
	issued_at: string;
	due_at: string;
	display_status: string;
	items?: {
		charge_name: string;
		container_size: string;
		unit_quantity: number;
		unit_rate: number;
		amount: number;
		shipment_reference: string | null;
		bill_of_lading: string | null;
		container_no: string | null;
	}[];
};

type PortalFinancePayload = { invoices?: CustomerInvoice[] };
type OverstayShipment = {
	shipment_id: string;
	shipment_reference: string | null;
	bill_of_lading: string | null;
	charge_count: number;
	amount_outstanding: number;
	currency: string;
};
const money = (amount: number, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
const date = (value: string) => {
	const parsed = new Date(value.includes("T") ? value : value.replace(" ", "T"));
	return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" });
};

export default function PortalInvoicesRoute() {
	const [invoices, setInvoices] = useState<CustomerInvoice[]>([]);
	const [overstayShipments, setOverstayShipments] = useState<OverstayShipment[]>([]);
	const [overstayError, setOverstayError] = useState("");
	const [creatingOverstayInvoice, setCreatingOverstayInvoice] = useState("");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [selectedInvoice, setSelectedInvoice] = useState<CustomerInvoice | null>(null);

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/portal/finance/");
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not load your invoices.");
			const payload = (result.code ?? {}) as PortalFinancePayload;
			setInvoices(Array.isArray(payload.invoices) ? payload.invoices : []);
			try {
				const overstayResponse = await http.get("/portal/finance/overstay/");
				const overstayResult = overstayResponse.data as Resp;
				if (overstayResult.error) throw new Error(typeof overstayResult.message === "string" ? overstayResult.message : "Could not load overstay charges.");
				const overstayPayload = (overstayResult.code ?? {}) as { shipments?: OverstayShipment[] };
				setOverstayShipments(Array.isArray(overstayPayload.shipments) ? overstayPayload.shipments : []);
				setOverstayError("");
			} catch (reason) {
				setOverstayShipments([]);
				setOverstayError(reason instanceof Error ? reason.message : "Could not load overstay charges.");
			}
		} catch (reason) {
			setInvoices([]);
			setError(reason instanceof Error ? reason.message : "Could not load your invoices.");
		} finally { setLoading(false); }
	}, []);

	useEffect(() => { void load(); }, [load]);

	const createOverstayInvoice = async (shipmentId: string) => {
		setCreatingOverstayInvoice(shipmentId);
		const form = new FormData();
		form.set("shipment_id", shipmentId);
		try {
			const response = await http.post("/portal/finance/overstay/", form);
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not issue an overstay invoice.");
			const invoice = result.code as { invoice_number?: string } | null;
			toast.success("Overstay invoice created" + (invoice?.invoice_number ? " · " + invoice.invoice_number : "") + ".");
			await load();
		} catch (reason) {
			toast.error(reason instanceof Error ? reason.message : "Could not issue an overstay invoice.");
		} finally {
			setCreatingOverstayInvoice("");
		}
	};

	const filtered = useMemo(() => {
		const query = search.trim().toLowerCase();
		return invoices.filter((invoice) => {
			const shipmentText = (invoice.items ?? []).map((item) => `${item.shipment_reference ?? ""} ${item.bill_of_lading ?? ""} ${item.container_no ?? ""}`).join(" ");
			const matchesText = `${invoice.invoice_number} ${invoice.category} ${invoice.description ?? ""} ${shipmentText}`.toLowerCase().includes(query);
			const matchesStatus = statusFilter === "ALL" || invoice.display_status.toUpperCase() === statusFilter;
			return matchesText && matchesStatus;
		});
	}, [invoices, search, statusFilter]);

	const outstanding = invoices.filter((invoice) => invoice.display_status !== "Void").reduce((sum, invoice) => sum + Math.max(0, invoice.balance), 0);
	const overdue = invoices.filter((invoice) => invoice.display_status === "Overdue");
	const paid = invoices.filter((invoice) => invoice.display_status !== "Void").reduce((sum, invoice) => sum + invoice.paid_amount, 0);

	const exportCsv = () => {
		const columns = ["Invoice", "Category", "Description", "Shipment", "Bill of lading", "Containers", "Amount", "Paid", "Balance", "Issued", "Due", "Status"];
		const rows = filtered.map((invoice) => [invoice.invoice_number, invoice.category, invoice.description, invoice.items?.[0]?.shipment_reference, invoice.items?.[0]?.bill_of_lading, (invoice.items ?? []).map((item) => item.container_no).filter(Boolean).join("; "), invoice.amount, invoice.paid_amount, invoice.balance, invoice.issued_at, invoice.due_at, invoice.display_status]);
		const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = `trinu-invoices-${new Date().toLocaleDateString("en-CA")}.csv`;
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	return (
		<AppShell title="Invoices" eyebrow="Stakeholder Billing Center">
			<WorkspacePageHeader eyebrow="Consignee & clearing agent financial ledger" title="Customer invoices & billing" detail="Operators issue shipment invoices before your organisation submits payment details against them." actions={<>
				<Button variant="outline" onClick={exportCsv} disabled={!filtered.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Export CSV</Button>
				<Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh invoices" className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button>
				<Link to="/portal/payments"><Button className="bg-orange text-white hover:bg-orange-deep">Pay an invoice <ArrowRight className="size-4" /></Button></Link>
			</>} />

			{overstayError && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{overstayError}</span><Button variant="outline" size="sm" disabled={loading} onClick={() => void load()}>{loading ? "Retrying…" : "Retry"}</Button></div>}
			{overstayShipments.length > 0 && <section className="rounded-xl bg-paper p-5 ring-1 ring-line sm:p-6"><div className="mb-4"><p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">Storage billing</p><h2 className="mt-1 font-display text-xl font-bold text-ink">Outstanding overstay charges</h2><p className="mt-1 text-sm text-ink-soft">Create an invoice from your actual accrued storage charges. It will appear with your other invoices for payment.</p></div><div className="grid gap-3 md:grid-cols-2">{overstayShipments.map((shipment) => <article key={shipment.shipment_id} className="rounded-lg border border-line bg-sand/40 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold text-ink">{shipment.shipment_reference || "Shipment"}</p><p className="mt-1 text-xs text-ink-soft">B/L {shipment.bill_of_lading || "—"} · {shipment.charge_count} daily container charges</p></div><p className="font-mono text-sm font-semibold text-ink">{money(shipment.amount_outstanding, shipment.currency)}</p></div><Button size="sm" disabled={loading || creatingOverstayInvoice !== ""} onClick={() => void createOverstayInvoice(shipment.shipment_id)} className="mt-4 bg-orange text-white hover:bg-orange-deep">{creatingOverstayInvoice === shipment.shipment_id ? "Creating invoice…" : "Create overstay invoice"} <ArrowRight className="size-4" /></Button></article>)}</div></section>}
			{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" disabled={loading} onClick={() => void load()}>{loading ? "Retrying…" : "Retry"}</Button></div>}
			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Outstanding balance" value={loading ? "…" : money(outstanding)} detail={`${invoices.filter((invoice) => invoice.balance > 0).length} open invoices`} tone="warning" icon={FileCheck2} /><Metric label="Overdue invoices" value={loading ? "…" : String(overdue.length)} detail={money(overdue.reduce((sum, invoice) => sum + invoice.balance, 0))} tone={overdue.length ? "critical" : "success"} icon={FileCheck2} /><Metric label="Payments applied" value={loading ? "…" : money(paid)} detail="Reconciled against your invoices" tone="success" icon={FileCheck2} /><Metric label="Invoices" value={loading ? "…" : String(invoices.length)} detail="Current billing records" icon={FileCheck2} /></div>

			<section className="rounded-xl bg-paper ring-1 ring-line">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search invoice, charge, or description..." className="h-10 border-line bg-sand pl-9 text-sm" /></div><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-line bg-paper px-3 text-xs text-ink"><option value="ALL">All statuses</option>{["ISSUED", "PARTIALLY PAID", "OVERDUE", "PAID", "VOID"].map((status) => <option key={status} value={status}>{status}</option>)}</select></div>
				<div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3 font-medium">Invoice</th><th className="px-4 py-3 font-medium">Charge</th><th className="px-4 py-3 font-medium">Shipment / B/L</th><th className="px-4 py-3 font-medium">Issued / Due</th><th className="px-4 py-3 font-medium">Amount</th><th className="px-4 py-3 font-medium">Balance</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3" /></tr></thead><tbody className="divide-y divide-line">{filtered.map((invoice) => { const item = invoice.items?.[0]; return <tr key={invoice.id} className="hover:bg-sand/50"><td className="px-4 py-3"><span className="font-mono text-xs font-semibold text-orange-deep">{invoice.invoice_number}</span></td><td className="px-4 py-3"><p className="font-medium text-ink">{item?.charge_name ?? invoice.category}</p><p className="mt-1 max-w-xs truncate text-xs text-ink-soft">{invoice.description || "—"}</p></td><td className="px-4 py-3 text-xs text-ink"><p>{item?.shipment_reference || "Legacy invoice"}</p><p className="mt-1 text-ink-soft">{item?.bill_of_lading ? `B/L ${item.bill_of_lading}` : "—"}</p></td><td className="px-4 py-3 text-xs text-ink-soft">{date(invoice.issued_at)}<br />Due {date(invoice.due_at)}</td><td className="px-4 py-3 font-mono text-xs text-ink">{money(invoice.amount, invoice.currency)}</td><td className="px-4 py-3 font-mono text-xs font-semibold text-ink">{money(invoice.balance, invoice.currency)}</td><td className="px-4 py-3"><StatusBadge label={invoice.display_status} tone={statusTone(invoice.display_status)} /></td><td className="px-4 py-3 text-right"><Button variant="ghost" size="sm" onClick={() => setSelectedInvoice(invoice)} aria-label={`View invoice ${invoice.invoice_number}`}><Eye className="size-4" /></Button><Link to={`/portal/payments?invoice_id=${encodeURIComponent(invoice.id)}`}><Button variant="ghost" size="sm" className="text-orange-deep">Remit <ArrowRight className="ml-1 size-3.5" /></Button></Link></td></tr>; })}</tbody></table></div>
				{loading && <p className="p-10 text-center text-sm text-ink-soft">Loading invoice records…</p>}{!loading && !error && !filtered.length && <p className="p-10 text-center text-sm text-ink-soft">No invoices match your filters.</p>}
				<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">Showing {filtered.length} of {invoices.length} invoice records · Amounts in NGN</div>
			</section>

			{selectedInvoice && <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(event) => event.target === event.currentTarget && setSelectedInvoice(null)}><div role="dialog" aria-modal="true" aria-labelledby="invoice-detail-title" className="w-full max-w-lg rounded-xl bg-paper p-6 shadow-2xl ring-1 ring-line"><div className="flex items-start justify-between gap-3"><div><p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">Invoice detail</p><h3 id="invoice-detail-title" className="mt-1 font-display text-xl font-bold text-ink">{selectedInvoice.invoice_number}</h3></div><Button variant="ghost" size="sm" onClick={() => setSelectedInvoice(null)}>Close</Button></div><div className="mt-5 space-y-3 text-sm"><Detail label="Category" value={selectedInvoice.category} /><Detail label="Description" value={selectedInvoice.description || "—"} />{(selectedInvoice.items ?? []).map((item, index) => <div key={`${item.charge_name}-${item.container_no ?? "bl"}-${index}`} className="rounded-lg bg-sand/60 p-3"><p className="font-semibold text-ink">{item.charge_name}</p><p className="mt-1 text-xs text-ink-soft">Shipment {item.shipment_reference || "—"} · B/L {item.bill_of_lading || "—"}</p>{item.container_no && <p className="mt-1 font-mono text-xs text-ink-soft">{item.container_no} · {item.container_size}</p>}<p className="mt-2 text-right font-mono text-xs text-ink">{money(item.unit_rate, selectedInvoice.currency)} × {item.unit_quantity} = {money(item.amount, selectedInvoice.currency)}</p></div>)}<Detail label="Amount" value={money(selectedInvoice.amount, selectedInvoice.currency)} /><Detail label="Payments applied" value={money(selectedInvoice.paid_amount, selectedInvoice.currency)} /><Detail label="Balance" value={money(selectedInvoice.balance, selectedInvoice.currency)} /><Detail label="Issued / due" value={`${date(selectedInvoice.issued_at)} · ${date(selectedInvoice.due_at)}`} /><Detail label="Status" value={selectedInvoice.display_status} /></div></div></div>}
		</AppShell>
	);
}

function Detail({ label, value }: { label: string; value: string }) {
	return <div className="flex justify-between gap-4 border-b border-line pb-2"><span className="text-ink-soft">{label}</span><span className="text-right font-medium text-ink">{value}</span></div>;
}
