import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, Download, Filter, Plus, Search, X } from "lucide-react";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Link } from "@/components/router-link";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type InvoiceItem = {
	charge_name: string; category: string; unit_basis: string; container_size: string;
	unit_quantity: number; unit_rate: number; amount: number; shipment_reference: string | null;
	bill_of_lading: string | null; container_no: string | null;
};
type Invoice = {
	id: string; invoice_number: string; organisation_id: string; customer: string; category: string;
	description?: string | null; amount: number; currency: string; issued_at: string; due_at: string;
	display_status: string; paid_amount: number; balance: number; items: InvoiceItem[];
};
type Organisation = { id: string; name: string };
type Shipment = {
	id: string; organisation_id: string; customer: string; shipment_reference: string | null;
	shipment_type: string; bill_of_lading: string | null; status: string;
};
type Container = { id: string; shipment_id: string; container_no: string; size: string | null };
type ChargeRule = {
	charge_key: string; charge_name: string; category: string; unit_basis: "PER_CONTAINER" | "PER_BILL_OF_LADING";
	container_size: string; amount: number; currency: string;
};
type Payload = {
	invoices?: Invoice[]; organisations?: Organisation[]; shipments?: Shipment[];
	containers?: Container[]; charge_rules?: ChargeRule[];
};
const money = (amount: number, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
const date = (value: string) => { const parsed = new Date(value); return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString(); };
const localDate = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
const shipmentCategory = (shipment: Shipment) => {
	const type = shipment.shipment_type.toUpperCase();
	return type.includes("TRANS") ? "TRANSFER" : type.includes("EXPORT") ? "EXPORT" : "IMPORT";
};
const containerSize = (value: string | null) => {
	const normalised = (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
	return normalised.startsWith("20") ? "20FT" : normalised.startsWith("40") ? "40FT" : "";
};

export default function FinanceInvoicesRoute() {
	const location = useLocation();
	const navigate = useNavigate();
	const isCreatePage = location.pathname.endsWith("/new");
	const [invoices, setInvoices] = useState<Invoice[]>([]);
	const [organisations, setOrganisations] = useState<Organisation[]>([]);
	const [shipments, setShipments] = useState<Shipment[]>([]);
	const [containers, setContainers] = useState<Container[]>([]);
	const [chargeRules, setChargeRules] = useState<ChargeRule[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [query, setQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [saving, setSaving] = useState(false);
	const [selected, setSelected] = useState<Invoice | null>(null);
	const [organisationId, setOrganisationId] = useState("");
	const [shipmentId, setShipmentId] = useState("");
	const [chargeKey, setChargeKey] = useState("");
	const [selectedContainerIds, setSelectedContainerIds] = useState<string[]>([]);
	const [dueAt, setDueAt] = useState(() => { const due = new Date(); due.setDate(due.getDate() + 14); return localDate(due); });

	const load = async () => {
		setLoading(true); setError("");
		try {
			const response = await http.get("/finance/invoices/");
			const body = response.data as Resp;
			if (body.error) throw new Error(typeof body.data === "string" ? body.data : "Could not load the invoice ledger.");
			const data = (body.code ?? {}) as Payload;
			setInvoices(Array.isArray(data.invoices) ? data.invoices : []);
			setOrganisations(Array.isArray(data.organisations) ? data.organisations : []);
			setShipments(Array.isArray(data.shipments) ? data.shipments : []);
			setContainers(Array.isArray(data.containers) ? data.containers : []);
			setChargeRules(Array.isArray(data.charge_rules) ? data.charge_rules : []);
		} catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load the invoice ledger."); }
		finally { setLoading(false); }
	};
	useEffect(() => { void load(); }, []);

	const filtered = useMemo(() => invoices.filter((invoice) => {
		const shipmentText = invoice.items.map((item) => `${item.shipment_reference ?? ""} ${item.bill_of_lading ?? ""} ${item.container_no ?? ""}`).join(" ");
		const text = `${invoice.invoice_number} ${invoice.customer} ${invoice.category} ${invoice.description ?? ""} ${shipmentText}`.toLowerCase();
		return text.includes(query.trim().toLowerCase()) && (statusFilter === "ALL" || invoice.display_status.toUpperCase() === statusFilter);
	}), [invoices, query, statusFilter]);
	const outstanding = invoices.reduce((sum, item) => sum + Math.max(0, item.balance), 0);
	const overdue = invoices.filter((item) => item.display_status === "Overdue").reduce((sum, item) => sum + item.balance, 0);
	const collected = invoices.reduce((sum, item) => sum + item.paid_amount, 0);
	const selectedShipment = shipments.find((shipment) => shipment.id === shipmentId);
	const availableShipments = shipments.filter((shipment) => shipment.organisation_id === organisationId);
	const shipmentRules = selectedShipment ? chargeRules.filter((rule) => rule.category === shipmentCategory(selectedShipment)) : [];
	const availableCharges = Array.from(new Map(shipmentRules.map((rule) => [rule.charge_key, rule])).values());
	const selectedChargeRules = shipmentRules.filter((rule) => rule.charge_key === chargeKey);
	const selectedCharge = selectedChargeRules[0];
	const shipmentContainers = containers.filter((container) => container.shipment_id === shipmentId);
	const selectedContainers = shipmentContainers.filter((container) => selectedContainerIds.includes(container.id));
	const priceForContainer = (container: Container) => {
		const size = containerSize(container.size);
		return selectedChargeRules.find((rule) => rule.container_size === size)?.amount
			?? selectedChargeRules.find((rule) => rule.container_size === "ALL")?.amount;
	};
	const invoiceEstimate = selectedCharge?.unit_basis === "PER_BILL_OF_LADING"
		? selectedChargeRules.find((rule) => rule.container_size === "ALL")?.amount ?? null
		: selectedContainers.length > 0 && selectedContainers.every((container) => priceForContainer(container) !== undefined)
			? selectedContainers.reduce((sum, container) => sum + (priceForContainer(container) ?? 0), 0)
			: null;

	const resetForm = () => {
		setOrganisationId(""); setShipmentId(""); setChargeKey(""); setSelectedContainerIds([]);
		const due = new Date(); due.setDate(due.getDate() + 14); setDueAt(localDate(due));
	};
	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!selectedCharge || invoiceEstimate === null || invoiceEstimate <= 0) return;
		setSaving(true);
		const data = new FormData();
		data.set("organisation_id", organisationId);
		data.set("shipment_id", shipmentId);
		data.set("charge_key", chargeKey);
		data.set("container_ids", JSON.stringify(selectedCharge.unit_basis === "PER_CONTAINER" ? selectedContainerIds : []));
		data.set("due_at", dueAt);
		try {
			const response = await http.post("/finance/invoices/", data);
			const body = response.data as Resp;
			if (body.error) throw new Error(typeof body.data === "string" ? body.data : "Could not issue this invoice.");
			const result = body.code as { invoice_number?: string; amount?: number } | null;
			toast.success(`Invoice ${result?.invoice_number ?? "issued"} for ${money(result?.amount ?? invoiceEstimate)}.`);
			resetForm(); navigate("/finance/invoices"); await load();
		} catch (reason) { toast.error(reason instanceof Error ? reason.message : "Could not issue this invoice."); }
		finally { setSaving(false); }
	};

	const exportCsv = () => {
		const columns = ["Invoice", "Customer", "Category", "Description", "Shipment", "Bill of lading", "Containers", "Amount", "Paid", "Balance", "Issued", "Due", "Status"];
		const rows = filtered.map((item) => [item.invoice_number, item.customer, item.category, item.description, item.items[0]?.shipment_reference, item.items[0]?.bill_of_lading, item.items.map((line) => line.container_no).filter(Boolean).join("; "), item.amount, item.paid_amount, item.balance, item.issued_at, item.due_at, item.display_status]);
		const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "trinu-invoices.csv"; link.click(); URL.revokeObjectURL(url);
	};

	const toggleContainer = (id: string) => setSelectedContainerIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
	const closeCreatePage = () => { resetForm(); navigate("/finance/invoices"); };
	const createForm = <form onSubmit={submit} className="space-y-4">
		<label className="block text-xs font-semibold text-ink-soft">Customer account<select required value={organisationId} onChange={(event) => { setOrganisationId(event.target.value); setShipmentId(""); setChargeKey(""); setSelectedContainerIds([]); }} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="">Select a verified organisation</option>{organisations.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
		<label className="block text-xs font-semibold text-ink-soft">Shipment<select required value={shipmentId} onChange={(event) => { setShipmentId(event.target.value); setChargeKey(""); setSelectedContainerIds([]); }} disabled={!organisationId} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="">{organisationId ? "Select a shipment" : "Select an organisation first"}</option>{availableShipments.map((item) => <option key={item.id} value={item.id}>{item.shipment_reference || item.id} · {item.shipment_type} · B/L {item.bill_of_lading || "not recorded"}</option>)}</select>{selectedShipment && <span className="mt-1 block font-normal">Status: {selectedShipment.status.replaceAll("_", " ")}</span>}</label>
		<label className="block text-xs font-semibold text-ink-soft">Terminal charge<select required value={chargeKey} onChange={(event) => { setChargeKey(event.target.value); setSelectedContainerIds([]); }} disabled={!selectedShipment} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="">{selectedShipment ? "Select a configured charge" : "Select a shipment first"}</option>{availableCharges.map((rule) => <option key={rule.charge_key} value={rule.charge_key}>{rule.charge_name} · {rule.unit_basis === "PER_BILL_OF_LADING" ? "per B/L" : "per container"}</option>)}</select></label>
		{selectedCharge?.unit_basis === "PER_CONTAINER" && <fieldset className="rounded-lg border border-line p-3"><legend className="px-1 text-xs font-semibold text-ink-soft">Select containers</legend>{shipmentContainers.length ? <div className="max-h-52 space-y-2 overflow-y-auto">{shipmentContainers.map((container) => { const rate = priceForContainer(container); return <label key={container.id} className="flex items-center justify-between gap-3 rounded-md bg-sand/50 p-2.5 text-xs"><span className="flex items-center gap-2"><input type="checkbox" checked={selectedContainerIds.includes(container.id)} onChange={() => toggleContainer(container.id)} className="accent-orange" /><span className="font-mono font-semibold text-ink">{container.container_no}</span><span className="text-ink-soft">{container.size || "Size unknown"}</span></span><span className="font-mono text-ink">{rate === undefined ? "No configured rate" : money(rate)}</span></label>; })}</div> : <p className="py-3 text-xs text-ink-soft">This shipment has no registered containers.</p>}</fieldset>}
		{selectedCharge?.unit_basis === "PER_BILL_OF_LADING" && <div className="rounded-lg bg-sand p-3 text-xs leading-5 text-ink-soft">This charge is invoiced once against shipment {selectedShipment?.shipment_reference || "selected above"} and bill of lading {selectedShipment?.bill_of_lading || "not recorded"}.</div>}
		{selectedCharge && <div className="flex items-center justify-between rounded-lg border border-orange/20 bg-orange/5 p-3 text-sm"><span className="font-medium text-ink">Calculated invoice total</span><span className="font-mono font-bold text-orange-deep">{invoiceEstimate === null ? "Select billable containers" : money(invoiceEstimate)}</span></div>}
		<label className="block text-xs font-semibold text-ink-soft">Due date<Input required type="date" value={dueAt} onChange={(event) => setDueAt(event.target.value)} className="mt-1.5 border-line bg-sand text-ink" /></label>
		<div className="flex justify-end gap-2 border-t border-line pt-4"><Button type="button" variant="outline" onClick={closeCreatePage}>Cancel</Button><Button type="submit" disabled={saving || !selectedCharge || invoiceEstimate === null || invoiceEstimate <= 0} className="bg-orange text-white hover:bg-orange-deep">{saving ? "Issuing…" : "Issue invoice"}</Button></div>
	</form>;

	return <AppShell title="Invoices" eyebrow="Finance Workspace · Billing Ledger">
		<WorkspacePageHeader eyebrow={isCreatePage ? "Commercial billing · New charge" : "Commercial billing · Terminal obligations"} title={isCreatePage ? "Issue a shipment invoice" : "Invoicing & tariff ledger"} detail={isCreatePage ? "Choose the organisation, shipment, charge and billable containers. The invoice total is calculated from configured terminal rates." : "Issue a configured charge against a shipment, review reconciled receipts, and track customer balances."} actions={isCreatePage ? <Button variant="outline" onClick={closeCreatePage} className="border-line bg-paper text-ink">Back to invoices</Button> : <>
			<Button variant="outline" onClick={exportCsv} disabled={!filtered.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Export ledger</Button>
			<Link to="/finance/invoices/new" className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-orange px-4 text-sm font-semibold text-white hover:bg-orange-deep"><Plus className="size-4" /> Create invoice</Link>
		</>} />
		{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" disabled={loading} onClick={() => void load()}>{loading ? "Retrying…" : "Retry"}</Button></div>}
		{isCreatePage ? <section className="mx-auto w-full max-w-3xl rounded-xl bg-paper p-5 ring-1 ring-line sm:p-7">{loading ? <p className="py-8 text-center text-sm text-ink-soft">Loading invoice configuration…</p> : createForm}</section> : <>
		<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Outstanding" value={money(outstanding)} detail={`${invoices.filter((item) => item.balance > 0).length} open invoices`} tone="warning" icon={AlertTriangle} /><Metric label="Reconciled" value={money(collected)} detail="Recorded against invoices" tone="success" icon={CheckCircle2} /><Metric label="Overdue" value={money(overdue)} detail={`${invoices.filter((item) => item.display_status === "Overdue").length} past due`} tone="critical" icon={Clock3} /><Metric label="Invoices" value={String(invoices.length)} detail="Current ledger records" icon={CheckCircle2} /></div>
		<section className="rounded-xl bg-paper ring-1 ring-line"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div className="relative min-w-[260px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search invoice, shipment, container, or customer..." className="h-10 border-line bg-sand pl-9 text-sm text-ink" /></div><div className="flex items-center gap-2"><Filter className="size-3.5 text-ink-soft" /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-line bg-paper px-2 text-xs text-ink"><option value="ALL">All statuses</option>{["ISSUED", "OVERDUE", "PARTIALLY PAID", "PAID", "VOID"].map((value) => <option key={value} value={value}>{value}</option>)}</select><Button variant="outline" onClick={() => void load()} disabled={loading}>Refresh</Button></div></div>
			<div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3 font-medium">Invoice</th><th className="px-4 py-3 font-medium">Customer</th><th className="px-4 py-3 font-medium">Charge</th><th className="px-4 py-3 font-medium">Shipment / B/L</th><th className="px-4 py-3 font-medium">Containers</th><th className="px-4 py-3 font-medium">Amount</th><th className="px-4 py-3 font-medium">Balance</th><th className="px-4 py-3 font-medium">Due date</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3" /></tr></thead><tbody className="divide-y divide-line">{filtered.map((invoice) => { const item = invoice.items[0]; const containerCount = invoice.items.filter((line) => line.container_no).length; return <tr key={invoice.id} className="hover:bg-sand/60"><td className="px-4 py-3.5"><p className="font-mono text-xs font-semibold text-orange-deep">{invoice.invoice_number}</p><p className="mt-1 font-mono text-[10px] text-ink-soft">Issued {date(invoice.issued_at)}</p></td><td className="px-4 py-3.5 font-medium text-ink">{invoice.customer}</td><td className="px-4 py-3.5 text-xs text-ink-soft">{item?.charge_name ?? invoice.category}</td><td className="px-4 py-3.5 text-xs text-ink"><p>{item?.shipment_reference ?? "Legacy invoice"}</p><p className="mt-1 text-ink-soft">{item?.bill_of_lading ? `B/L ${item.bill_of_lading}` : "—"}</p></td><td className="px-4 py-3.5 text-xs text-ink-soft">{containerCount ? `${containerCount} · ${invoice.items.map((line) => line.container_no).filter(Boolean).join(", ")}` : "—"}</td><td className="px-4 py-3.5 font-mono text-xs font-bold text-ink">{money(invoice.amount, invoice.currency)}</td><td className="px-4 py-3.5 font-mono text-xs text-ink">{money(invoice.balance, invoice.currency)}</td><td className="px-4 py-3.5 text-xs text-ink-soft">{date(invoice.due_at)}</td><td className="px-4 py-3.5"><StatusBadge label={invoice.display_status} tone={statusTone(invoice.display_status)} /></td><td className="px-4 py-3.5 text-right"><Button variant="ghost" size="sm" onClick={() => setSelected(invoice)} className="text-xs text-orange-deep">Details <ArrowRight className="ml-1 size-3.5" /></Button></td></tr>; })}</tbody></table></div>
			{loading && <div className="p-10 text-center text-sm text-ink-soft">Loading invoice records…</div>}{!loading && !filtered.length && !error && <div className="p-10 text-center text-sm text-ink-soft">No invoice records match your filters.</div>}<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">Showing {filtered.length} of {invoices.length} billing records · NGN</div>
		</section></>}
		{selected && <Modal title={selected.invoice_number} close={() => setSelected(null)}><div className="space-y-4 text-sm"><Detail label="Customer" value={selected.customer} /><Detail label="Charge category" value={selected.category} /><Detail label="Description" value={selected.description || "—"} />{selected.items.map((item, index) => <div key={`${item.charge_name}-${item.container_no ?? "bl"}-${index}`} className="rounded-lg bg-sand/60 p-3"><p className="font-semibold text-ink">{item.charge_name}</p><p className="mt-1 text-xs text-ink-soft">Shipment {item.shipment_reference || "—"} · B/L {item.bill_of_lading || "—"}</p>{item.container_no && <p className="mt-1 font-mono text-xs text-ink-soft">{item.container_no} · {item.container_size}</p>}<p className="mt-2 text-right font-mono text-xs text-ink">{money(item.unit_rate)} × {item.unit_quantity} = {money(item.amount)}</p></div>)}<Detail label="Amount" value={money(selected.amount, selected.currency)} /><Detail label="Paid" value={money(selected.paid_amount, selected.currency)} /><Detail label="Balance" value={money(selected.balance, selected.currency)} /><Detail label="Issued" value={date(selected.issued_at)} /><Detail label="Due" value={date(selected.due_at)} /><Detail label="Status" value={selected.display_status} /></div></Modal>}
	</AppShell>;
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) { return <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/40 p-4" onMouseDown={(event) => event.target === event.currentTarget && close()}><div className="my-auto w-full max-w-2xl rounded-xl bg-paper p-6 shadow-2xl ring-1 ring-line"><div className="mb-5 flex items-start justify-between border-b border-line pb-4"><div><p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">Finance ledger</p><h3 className="mt-1 font-display text-xl font-bold text-ink">{title}</h3></div><Button variant="ghost" size="icon" onClick={close} aria-label="Close"><X /></Button></div>{children}</div></div>; }
function Detail({ label, value }: { label: string; value: string }) { return <div className="flex justify-between gap-4 border-b border-line pb-2"><span className="text-ink-soft">{label}</span><span className="text-right font-medium text-ink">{value}</span></div>; }
