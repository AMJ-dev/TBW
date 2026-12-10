import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, Coins, Download, RefreshCw, TrendingUp, Wallet } from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { http, type Resp } from "@/lib/httpClient";

type Invoice = {
	id: string;
	invoice_number: string;
	customer: string;
	category: string;
	amount: number;
	balance: number;
	paid_amount: number;
	issued_at: string;
	display_status: string;
};

type Payment = {
	id: string;
	payment_reference: string;
	receipt_number: string;
	customer: string;
	amount: number;
	currency: string;
	status: string;
	received_at: string;
};

type FinanceDashboardData = { invoices: Invoice[]; payments: Payment[] };
type LedgerPayload = { invoices?: Invoice[]; payments?: Payment[] };

const money = (amount: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(amount);
const displayDate = (value: string) => {
	const parsed = new Date(value.includes("T") ? value : value.replace(" ", "T"));
	return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString("en-NG", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

export default function FinanceDashboardRoute() {
	const [data, setData] = useState<FinanceDashboardData>({ invoices: [], payments: [] });
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const [invoiceResponse, paymentResponse] = await Promise.all([
				http.get("/finance/invoices/"),
				http.get("/finance/payments/"),
			]);
			const invoiceResult = invoiceResponse.data as Resp;
			const paymentResult = paymentResponse.data as Resp;
			if (invoiceResult.error || paymentResult.error) {
				throw new Error("Could not load the finance ledgers.");
			}
			const invoicePayload = (invoiceResult.code ?? {}) as LedgerPayload;
			const paymentPayload = (paymentResult.code ?? {}) as LedgerPayload;
			setData({
				invoices: Array.isArray(invoicePayload.invoices) ? invoicePayload.invoices : [],
				payments: Array.isArray(paymentPayload.payments) ? paymentPayload.payments : [],
			});
		} catch (reason) {
			setData({ invoices: [], payments: [] });
			setError(reason instanceof Error ? reason.message : "Could not load the finance ledgers.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { void load(); }, [load]);

	const metrics = useMemo(() => {
		const now = new Date();
		const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
		const monthPayments = data.payments.filter((payment) => payment.status === "RECONCILED" && payment.received_at.startsWith(monthKey));
		const outstandingInvoices = data.invoices.filter((invoice) => invoice.display_status !== "Void" && invoice.balance > 0);
		const unallocatedPayments = data.payments.filter((payment) => payment.status === "UNALLOCATED");
		const pendingPayments = data.payments.filter((payment) => payment.status === "PENDING");
		const categoryTotals = new Map<string, number>();
		for (const invoice of data.invoices) {
			if (invoice.display_status === "Void") continue;
			categoryTotals.set(invoice.category, (categoryTotals.get(invoice.category) ?? 0) + invoice.amount);
		}
		const totalInvoiced = [...categoryTotals.values()].reduce((sum, value) => sum + value, 0);
		const categories = [...categoryTotals.entries()]
			.map(([label, amount]) => ({ label, amount, share: totalInvoiced > 0 ? amount / totalInvoiced * 100 : 0 }))
			.sort((a, b) => b.amount - a.amount);
		return {
			monthCollections: monthPayments.reduce((sum, payment) => sum + payment.amount, 0),
			monthPaymentCount: monthPayments.length,
			outstanding: outstandingInvoices.reduce((sum, invoice) => sum + Math.max(0, invoice.balance), 0),
			overdue: outstandingInvoices.filter((invoice) => invoice.display_status === "Overdue"),
			unallocated: unallocatedPayments.reduce((sum, payment) => sum + payment.amount, 0),
			unallocatedCount: unallocatedPayments.length,
			pending: pendingPayments.reduce((sum, payment) => sum + payment.amount, 0),
			pendingCount: pendingPayments.length,
			categories,
		};
	}, [data]);

	const recentPayments = data.payments.slice(0, 6);

	return (
		<AppShell title="Finance Dashboard" eyebrow="Finance Workspace · Revenue & Collections">
			<WorkspacePageHeader
				eyebrow="Commercial analytics · Treasury & collections"
				title="Revenue performance & settlement liquidity"
				detail="Current figures are calculated from issued invoices and the payment ledger."
				actions={<>
					<Link to="/reports/financial"><Button variant="outline" className="border-line bg-paper text-ink"><Download className="size-4" /> Financial report</Button></Link>
					<Button variant="outline" onClick={() => void load()} disabled={loading} className="border-line bg-paper text-ink" aria-label="Refresh finance dashboard"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button>
					<Link to="/finance/invoices"><Button className="bg-orange text-white hover:bg-orange-deep">View invoices <ArrowRight className="size-4" /></Button></Link>
				</>}
			/>

			{error && <div role="alert" className="rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}

			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<Metric label="Month-to-date Collections" value={loading ? "…" : money(metrics.monthCollections)} detail={`${metrics.monthPaymentCount} reconciled receipts this month`} tone="success" icon={Wallet} />
				<Metric label="Outstanding Receivables" value={loading ? "…" : money(metrics.outstanding)} detail={`${metrics.overdue.length} overdue invoices`} tone={metrics.overdue.length ? "critical" : "info"} icon={AlertTriangle} />
				<Metric label="Unallocated Receipts" value={loading ? "…" : money(metrics.unallocated)} detail={`${metrics.unallocatedCount} receipts need an invoice match`} tone="warning" icon={Coins} />
				<Metric label="Awaiting Reconciliation" value={loading ? "…" : money(metrics.pending)} detail={`${metrics.pendingCount} receipts awaiting review`} tone="info" icon={Clock3} />
			</div>

			<div className="grid gap-6 lg:grid-cols-12">
				<section className="rounded-xl bg-paper p-6 ring-1 ring-line lg:col-span-7">
					<div className="flex items-center justify-between border-b border-line pb-4">
						<div><h3 className="font-display text-base font-bold text-ink">Issued charges by category</h3><p className="text-xs text-ink-soft">Non-void invoices returned by the finance ledger</p></div>
						<Link to="/finance/tax" className="text-xs font-semibold text-orange-deep hover:underline">Review tax rules →</Link>
					</div>
					{loading ? <p className="py-10 text-center text-sm text-ink-soft">Loading invoice data…</p> : metrics.categories.length ? (
						<div className="mt-5 space-y-4">
							{metrics.categories.map((category) => (
								<div key={category.label}>
									<div className="flex items-center justify-between gap-3 text-xs"><span className="font-medium text-ink">{category.label}</span><div className="flex items-center gap-3"><span className="font-mono font-bold text-ink">{money(category.amount)}</span><span className="w-10 text-right font-mono text-ink-soft">{category.share.toFixed(0)}%</span></div></div>
									<div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-sand"><div className="h-full rounded-full bg-orange" style={{ width: `${category.share}%` }} /></div>
								</div>
							))}
						</div>
					) : <p className="py-10 text-center text-sm text-ink-soft">No issued invoices are recorded yet.</p>}
					<div className="mt-6 flex items-center justify-between border-t border-line pt-4 text-xs text-ink-soft"><span>{data.invoices.length.toLocaleString()} invoices in the loaded ledger</span><Link to="/finance/collections" className="font-semibold text-orange-deep hover:underline">Open collections →</Link></div>
				</section>

				<section className="rounded-xl bg-paper p-6 ring-1 ring-line lg:col-span-5">
					<div className="flex items-center justify-between border-b border-line pb-4"><div><h3 className="font-display text-base font-bold text-ink">Recent receipts</h3><p className="text-xs text-ink-soft">Latest entries in the payments ledger</p></div><Link to="/finance/payments" className="text-xs font-semibold text-orange-deep hover:underline">View All</Link></div>
					{loading ? <p className="py-8 text-center text-sm text-ink-soft">Loading payment data…</p> : recentPayments.length ? (
						<div className="mt-2 divide-y divide-line">
							{recentPayments.map((payment) => (
								<div key={payment.id} className="py-3 first:pt-3 last:pb-0">
									<div className="flex items-start justify-between gap-3"><p className="text-xs font-semibold text-ink">{payment.customer}</p><span className="whitespace-nowrap font-mono text-xs font-bold text-orange-deep">{money(payment.amount)}</span></div>
									<div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-soft"><span className="font-mono">{payment.receipt_number || payment.payment_reference}</span><StatusBadge label={payment.status.replaceAll("_", " ")} tone={statusTone(payment.status)} /></div>
									<p className="mt-1 text-[10px] text-ink-soft">Received {displayDate(payment.received_at)}</p>
								</div>
							))}
						</div>
					) : <p className="py-8 text-center text-sm text-ink-soft">No receipts are recorded yet.</p>}
					<div className="mt-6 rounded-lg bg-sand p-4 ring-1 ring-line"><div className="flex items-center gap-2"><CheckCircle2 className="size-4 text-orange" /><p className="text-xs font-semibold text-ink">Financial clearance signal</p></div><p className="mt-1 text-[11px] leading-5 text-ink-soft">Reconciled payments update invoice balances. Release authorisation remains with the responsible officer.</p></div>
				</section>
			</div>
		</AppShell>
	);
}
