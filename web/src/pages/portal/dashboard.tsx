import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "@/components/router-link";
import {
	AlertTriangle,
	ArrowRight,
	Boxes,
	FileCheck2,
	FileText,
	RefreshCw,
	Ship,
	Wallet,
} from "lucide-react";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { http, type Resp } from "@/lib/httpClient";

type Shipment = {
	id: string;
	shipment_reference?: string | null;
	bill_of_lading?: string | null;
	status?: string | null;
	cargo_status?: string | null;
	container_count?: number | string | null;
	created_at?: string | null;
	manifest_requires_action?: boolean;
	manifest_action_status?: string | null;
};
type Invoice = { id: string; invoice_number: string; balance: number; display_status: string; currency: string; due_at: string };
type Payment = { id: string; receipt_number?: string | null; payment_reference: string; status: string; amount: number };
type ShipmentPayload = { shipments?: Shipment[] };
type FinancePayload = { invoices?: Invoice[]; payments?: Payment[] };
type PortalData = { shipments: Shipment[]; invoices: Invoice[]; payments: Payment[] };

const emptyData: PortalData = { shipments: [], invoices: [], payments: [] };
const money = (amount: number, currency = "NGN") => new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
const date = (value?: string | null) => {
	if (!value) return "—";
	const parsed = new Date(value.includes("T") ? value : `${value.slice(0, 10)}T00:00:00`);
	return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" });
};
const shipmentStatus = (shipment: Shipment) => String(shipment.cargo_status ?? shipment.status ?? "Submitted").replaceAll("_", " ");
const inTerminal = (shipment: Shipment) => /received|stored|in terminal|in yard|in warehouse/i.test(shipmentStatus(shipment)) && !/gate.?out|released|cancelled/i.test(shipmentStatus(shipment));

export default function PortalDashboardRoute() {
	const [data, setData] = useState<PortalData>(emptyData);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const [shipmentResponse, financeResponse] = await Promise.all([
				http.get("/portal/shipments/"),
				http.get("/portal/finance/"),
			]);
			const shipmentResult = shipmentResponse.data as Resp;
			const financeResult = financeResponse.data as Resp;
			if (shipmentResult.error || financeResult.error) throw new Error("Some account information could not be loaded. Refresh to try again.");
			const shipmentPayload = (shipmentResult.code ?? {}) as ShipmentPayload;
			const financePayload = (financeResult.code ?? {}) as FinancePayload;
			setData({
				shipments: Array.isArray(shipmentPayload.shipments) ? shipmentPayload.shipments : [],
				invoices: Array.isArray(financePayload.invoices) ? financePayload.invoices : [],
				payments: Array.isArray(financePayload.payments) ? financePayload.payments : [],
			});
		} catch (reason) {
			setData(emptyData);
			setError(reason instanceof Error ? reason.message : "Could not load the organisation overview.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { void load(); }, [load]);

	const metrics = useMemo(() => {
		const openInvoices = data.invoices.filter((invoice) => invoice.display_status !== "Void" && invoice.balance > 0);
		return {
			containers: data.shipments.reduce((total, shipment) => total + Number(shipment.container_count ?? 0), 0),
			inTerminal: data.shipments.filter(inTerminal).length,
			attention: data.shipments.filter((shipment) => shipment.manifest_requires_action).length,
			invoiceBalance: openInvoices.reduce((total, invoice) => total + invoice.balance, 0),
			openInvoices: openInvoices.length,
			pendingPayments: data.payments.filter((payment) => payment.status === "PENDING").length,
		};
	}, [data]);

	const attentionItems = useMemo(() => [
		...data.shipments.filter((shipment) => shipment.manifest_requires_action).map((shipment) => ({
			id: `shipment-${shipment.id}`,
			title: shipment.shipment_reference || shipment.bill_of_lading || "Shipment requires attention",
			detail: shipment.manifest_action_status || "Review the manifest discrepancy",
			href: `/portal/shipments/${shipment.id}`,
			icon: FileText,
		})),
		...data.invoices.filter((invoice) => invoice.display_status === "Overdue" && invoice.balance > 0).map((invoice) => ({
			id: `invoice-${invoice.id}`,
			title: `${invoice.invoice_number} is overdue`,
			detail: `${money(invoice.balance, invoice.currency)} outstanding · due ${date(invoice.due_at)}`,
			href: "/portal/invoices",
			icon: Wallet,
		})),
	], [data]);

	const recentShipments = data.shipments.slice(0, 6);

	return (
		<AppShell title="Organisation overview" eyebrow="Stakeholder workspace">
			<WorkspacePageHeader
				eyebrow="Organisation portal · Live account activity"
				title="Your terminal workspace"
				detail="Shipment progress, account obligations, and follow-up actions from your organisation’s current records."
				actions={<>
					<Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh organisation dashboard" className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>
					<Link to="/portal/shipment/new"><Button className="bg-orange text-white hover:bg-orange-deep">New shipment <ArrowRight className="size-4" /></Button></Link>
				</>}
			/>

			{error && <div role="alert" className="rounded-xl border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}

			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
				<Metric label="Shipments" value={loading ? "…" : data.shipments.length.toLocaleString()} detail="Current organisation records" tone="info" icon={Ship} />
				<Metric label="Containers declared" value={loading ? "…" : metrics.containers.toLocaleString()} detail="Across listed shipments" icon={Boxes} />
				<Metric label="In terminal" value={loading ? "…" : metrics.inTerminal.toLocaleString()} detail="Received or in storage" tone="success" icon={Boxes} />
				<Metric label="Open invoices" value={loading ? "…" : metrics.openInvoices.toLocaleString()} detail={money(metrics.invoiceBalance)} tone={metrics.invoiceBalance > 0 ? "warning" : "success"} icon={FileCheck2} />
				<Metric label="Shipment actions" value={loading ? "…" : metrics.attention.toLocaleString()} detail="Manifest items needing your review" tone={metrics.attention > 0 ? "critical" : "success"} icon={AlertTriangle} />
			</div>

			<div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
				<section className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line shadow-[0_10px_32px_rgba(39,34,27,0.04)]">
					<div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5">
						<div><h3 className="font-display text-lg font-bold text-ink">Recent shipments</h3><p className="mt-1 text-xs text-ink-soft">Latest records submitted by your organisation</p></div>
						<Link to="/portal/shipments" className="inline-flex items-center gap-1 text-xs font-semibold text-orange-deep hover:underline">All shipments <ArrowRight className="size-3.5" /></Link>
					</div>
					{loading ? <p className="p-10 text-center text-sm text-ink-soft">Loading shipment records…</p> : recentShipments.length ? (
						<div className="divide-y divide-line">
							{recentShipments.map((shipment) => <Link key={shipment.id} to={`/portal/shipments/${shipment.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-sand/50">
								<div className="flex min-w-0 items-center gap-3"><div className="grid size-10 shrink-0 place-items-center rounded-xl bg-orange/10 text-orange-deep"><Ship className="size-4" /></div><div className="min-w-0"><p className="truncate font-mono text-sm font-semibold text-ink">{shipment.shipment_reference || shipment.bill_of_lading || shipment.id}</p><p className="mt-1 truncate text-xs text-ink-soft">{shipment.bill_of_lading || "Bill of lading not provided"} · {Number(shipment.container_count ?? 0)} containers</p></div></div>
								<div className="flex items-center gap-3"><StatusBadge label={shipmentStatus(shipment)} tone={statusTone(shipmentStatus(shipment))} /><span className="hidden text-xs text-ink-soft sm:inline">{date(shipment.created_at)}</span><ArrowRight className="size-4 text-ink-soft" /></div>
							</Link>)}
						</div>
					) : <div className="p-10 text-center"><Ship className="mx-auto size-8 text-ink-soft/50" /><p className="mt-3 font-semibold text-ink">No shipments yet</p><p className="mt-1 text-sm text-ink-soft">Submitted shipments will appear here when saved.</p></div>}
					<div className="border-t border-line bg-sand/45 px-5 py-3 text-xs text-ink-soft">{metrics.pendingPayments.toLocaleString()} remittances awaiting finance review</div>
				</section>

				<div className="space-y-5">
					<section className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line shadow-[0_10px_32px_rgba(39,34,27,0.04)]">
						<div className="flex items-center justify-between border-b border-line p-5"><div><h3 className="font-display text-lg font-bold text-ink">Needs your attention</h3><p className="mt-1 text-xs text-ink-soft">Action based on saved shipment and invoice records</p></div><span className="rounded-full bg-orange/10 px-2.5 py-1 font-mono text-[10px] text-orange-deep">{attentionItems.length}</span></div>
						{attentionItems.length ? <div className="divide-y divide-line">{attentionItems.slice(0, 5).map((item) => { const Icon = item.icon; return <Link key={item.id} to={item.href} className="flex gap-3 p-4 transition-colors hover:bg-sand/50"><div className="grid size-9 shrink-0 place-items-center rounded-lg bg-orange/10 text-orange-deep"><Icon className="size-4" /></div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{item.title}</p><p className="mt-1 text-xs text-ink-soft">{item.detail}</p></div><ArrowRight className="mt-2 size-4 shrink-0 text-ink-soft" /></Link>; })}</div> : <div className="p-7 text-center"><FileCheck2 className="mx-auto size-7 text-emerald-600" /><p className="mt-2 text-sm font-semibold text-ink">Nothing needs review</p><p className="mt-1 text-xs text-ink-soft">No open manifest actions or overdue invoices were returned.</p></div>}
					</section>

					<section className="rounded-2xl bg-gradient-to-br from-slate to-ink p-5 text-sand shadow-[0_16px_36px_rgba(20,25,28,0.14)]">
						<div className="flex items-center gap-3"><div className="grid size-10 place-items-center rounded-xl bg-orange/15 text-orange"><Wallet className="size-5" /></div><div><p className="font-mono text-[9px] uppercase tracking-[0.18em] text-sand/60">Account balance</p><p className="mt-1 font-display text-xl font-bold">{loading ? "…" : money(metrics.invoiceBalance)}</p></div></div>
						<p className="mt-3 text-xs leading-5 text-sand/70">Only reconciled receipts reduce an invoice balance. Submit a remittance against an operator-issued invoice.</p>
						<Link to="/portal/payments" className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-orange hover:underline">Review payments <ArrowRight className="size-3.5" /></Link>
					</section>
				</div>
			</div>
		</AppShell>
	);
}

export { PortalDashboardRoute as PortalDashboard };
