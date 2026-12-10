import { useCallback, useEffect, useMemo, useState } from "react";
import {
	AlertCircle,
	ArrowLeft,
	ArrowRight,
	CalendarDays,
	Download,
	RefreshCw,
	Search,
	ShieldAlert,
	Warehouse,
} from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell, Metric, StatusBadge, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type OverstayRecord = {
	id: string;
	shipment_id: string;
	shipment_reference: string | null;
	bill_of_lading: string | null;
	container_no: string;
	container_size: string | null;
	consignee: string | null;
	organisation: string | null;
	cargo: string | null;
	storage_location: string;
	storage_date: string;
	days_in_storage: number;
	free_days: number;
	chargeable_days: number;
	accrued_amount: number;
	amount_paid: number;
	amount_outstanding: number;
	currency_code: string;
	is_overstay: boolean;
	is_escalated: boolean;
	waived_days: number;
	charge_days: number;
	last_charge_date: string | null;
	tariff_configured: boolean;
	status: string;
};

type OverstayResponse = {
	generated_at: string;
	summary: {
		containers_in_storage: number;
		overstay_flagged: number;
		escalated: number;
		accrued_amount: number;
		amount_outstanding: number;
	};
	storage_configuration: { configured: boolean; effective_from: string | null };
	records: OverstayRecord[];
};

const labelClass = "block font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft";

function formatCurrency(amount: number, currency = "NGN") {
	try {
		return new Intl.NumberFormat("en-NG", {
			style: "currency",
			currency,
			maximumFractionDigits: 2,
		}).format(amount);
	} catch {
		return `${currency} ${amount.toLocaleString("en-NG")}`;
	}
}

function formatDate(value: string | null | undefined) {
	if (!value) return "—";
	const date = new Date(`${value.slice(0, 10)}T00:00:00`);
	return Number.isNaN(date.getTime())
		? value
		: date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function csvCell(value: string | number | boolean | null | undefined) {
	const text = value === null || value === undefined ? "" : String(value);
	return `"${text.replaceAll('"', '""')}"`;
}

export default function OperationsOverstayPage() {
	const [records, setRecords] = useState<OverstayRecord[]>([]);
	const [summary, setSummary] = useState<OverstayResponse["summary"]>({
		containers_in_storage: 0,
		overstay_flagged: 0,
		escalated: 0,
		accrued_amount: 0,
		amount_outstanding: 0,
	});
	const [storageConfiguration, setStorageConfiguration] = useState<OverstayResponse["storage_configuration"]>({ configured: false, effective_from: null });
	const [generatedAt, setGeneratedAt] = useState("");
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [search, setSearch] = useState("");
	const [statusFilter, setStatusFilter] = useState("ALL");
	const [selectedId, setSelectedId] = useState<string | null>(null);

	const loadRecords = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/operations/overstay/");
			const result = response.data as Resp;
			const data = result.code as OverstayResponse | null;
			if (result.error || !data || !Array.isArray(data.records)) {
				throw new Error(String(result.message || result.data || "Could not load storage accruals."));
			}
			setRecords(data.records);
			setSummary(data.summary);
			setStorageConfiguration(data.storage_configuration);
			setGeneratedAt(data.generated_at);
		} catch (requestError) {
			const responseData = (requestError as { response?: { data?: Resp } }).response?.data;
			setError(
				typeof responseData?.message === "string"
					? responseData.message
					: requestError instanceof Error
						? requestError.message
						: "Could not load storage accruals. Refresh and try again.",
			);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void loadRecords();
	}, [loadRecords]);

	const selected = records.find((record) => record.id === selectedId) ?? null;
	const filteredRecords = useMemo(() => {
		const query = search.trim().toLowerCase();
		return records.filter((record) => {
			const matchesQuery = !query || [
				record.shipment_reference,
				record.bill_of_lading,
				record.container_no,
				record.consignee,
				record.organisation,
				record.cargo,
				record.storage_location,
			].some((value) => String(value ?? "").toLowerCase().includes(query));
			return matchesQuery && (statusFilter === "ALL" || record.status === statusFilter);
		});
	}, [records, search, statusFilter]);

	const exportRegister = () => {
		const columns: Array<[string, (record: OverstayRecord) => string | number | boolean | null | undefined]> = [
			["Shipment reference", (record) => record.shipment_reference],
			["Bill of lading", (record) => record.bill_of_lading],
			["Container", (record) => record.container_no],
			["Size", (record) => record.container_size],
			["Organisation", (record) => record.organisation],
			["Consignee", (record) => record.consignee],
			["Storage location", (record) => record.storage_location],
			["Storage date", (record) => record.storage_date],
			["Days in storage", (record) => record.days_in_storage],
			["Free days", (record) => record.free_days],
			["Chargeable days", (record) => record.chargeable_days],
			["Accrued amount", (record) => record.accrued_amount],
			["Paid amount", (record) => record.amount_paid],
			["Outstanding amount", (record) => record.amount_outstanding],
			["Currency", (record) => record.currency_code],
			["Status", (record) => record.status],
		];
		const rows = [
			columns.map(([label]) => csvCell(label)).join(","),
			...filteredRecords.map((record) => columns.map(([, value]) => csvCell(value(record))).join(",")),
		];
		const blob = new Blob(["\uFEFF", rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
		const url = URL.createObjectURL(blob);
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = `trinu-overstay-register-${new Date().toISOString().slice(0, 10)}.csv`;
		anchor.click();
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	const statuses = Array.from(new Set(records.map((record) => record.status)));

	return (
		<AppShell title="Overstay Management" eyebrow="Operations · Storage Control">
			<div className="space-y-5">
				{selected ? (
					<>
						<div className="flex flex-wrap items-center justify-between gap-3">
							<Button variant="outline" className="border-line" onClick={() => setSelectedId(null)}>
								<ArrowLeft className="mr-2 size-4" /> Back to storage register
							</Button>
							<StatusBadge label={selected.status} tone={statusTone(selected.status)} />
						</div>
						<section className="overflow-hidden rounded-xl border border-line bg-paper">
							<div className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-sand p-5">
								<div>
									<p className={labelClass}>Shipment reference</p>
									<h2 className="mt-1 font-display text-xl font-bold text-ink">{selected.shipment_reference || "Shipment reference unavailable"}</h2>
									<p className="mt-1 font-mono text-xs text-ink-soft">B/L: {selected.bill_of_lading || "—"}</p>
								</div>
								<div className="rounded-lg bg-orange/10 px-4 py-3">
									<p className={labelClass}>Outstanding accrual</p>
									<p className="mt-1 font-display text-xl font-bold text-orange-deep">{formatCurrency(selected.amount_outstanding, selected.currency_code)}</p>
								</div>
							</div>
							<div className="grid gap-5 p-5 sm:grid-cols-2 xl:grid-cols-4">
								<div><p className={labelClass}>Container</p><p className="mt-1 font-mono text-sm font-semibold text-ink">{selected.container_no} · {selected.container_size || "Size unavailable"}</p></div>
								<div><p className={labelClass}>Storage location</p><p className="mt-1 text-sm font-semibold text-ink">{selected.storage_location}</p></div>
								<div><p className={labelClass}>Storage started</p><p className="mt-1 text-sm font-semibold text-ink">{formatDate(selected.storage_date)}</p></div>
								<div><p className={labelClass}>Days in storage</p><p className="mt-1 text-sm font-semibold text-ink">{selected.days_in_storage}</p></div>
								<div><p className={labelClass}>Configured free period</p><p className="mt-1 text-sm font-semibold text-ink">{selected.free_days} days</p></div>
								<div><p className={labelClass}>Chargeable days in ledger</p><p className="mt-1 text-sm font-semibold text-ink">{selected.chargeable_days}</p></div>
								<div><p className={labelClass}>Accrued amount</p><p className="mt-1 text-sm font-semibold text-ink">{formatCurrency(selected.accrued_amount, selected.currency_code)}</p></div>
								<div><p className={labelClass}>Recorded payments</p><p className="mt-1 text-sm font-semibold text-ink">{formatCurrency(selected.amount_paid, selected.currency_code)}</p></div>
								<div><p className={labelClass}>Consignee</p><p className="mt-1 text-sm font-semibold text-ink">{selected.consignee || "—"}</p></div>
								<div><p className={labelClass}>Customer organisation</p><p className="mt-1 text-sm font-semibold text-ink">{selected.organisation || "—"}</p></div>
								<div><p className={labelClass}>Cargo</p><p className="mt-1 text-sm font-semibold text-ink">{selected.cargo || "—"}</p></div>
								<div><p className={labelClass}>Latest charge date</p><p className="mt-1 text-sm font-semibold text-ink">{formatDate(selected.last_charge_date)}</p></div>
							</div>
							<div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-sand/50 p-5">
								<p className="max-w-2xl text-xs leading-5 text-ink-soft">This view reads accrued charges from the daily storage ledger. Invoicing and receipt reconciliation remain in Finance.</p>
								<div className="flex flex-wrap gap-2">
									<Link to={`/operations/shipments/${selected.shipment_id}`}><Button variant="outline" className="border-line bg-paper text-ink">Open shipment <ArrowRight className="size-4" /></Button></Link>
									{selected.amount_outstanding > 0 && <Link to="/finance/invoices"><Button className="bg-orange text-white hover:bg-orange-deep">Open Finance <ArrowRight className="size-4" /></Button></Link>}
								</div>
							</div>
						</section>
					</>
				) : (
					<>
						<div className="flex flex-wrap items-end justify-between gap-4">
							<div>
								<p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Terminal operations · Storage control</p>
								<h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Overstay management</h2>
								<p className="mt-2 max-w-2xl text-sm leading-6 text-ink-soft">Monitor active storage against the current configuration and review recorded daily accruals.</p>
								{generatedAt && <p className="mt-1 text-xs text-ink-soft">Updated {new Date(generatedAt).toLocaleString("en-NG")}</p>}
							</div>
							<div className="flex gap-2">
								<Button variant="outline" className="border-line" onClick={() => void loadRecords()} disabled={loading}><RefreshCw className={`mr-2 size-4 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>
								<Button variant="outline" className="border-line" onClick={exportRegister} disabled={!filteredRecords.length}><Download className="mr-2 size-4" /> Export CSV</Button>
							</div>
						</div>

						{!storageConfiguration.configured && !loading && <div className="flex items-start gap-3 rounded-xl border border-amber/30 bg-amber/10 p-4 text-sm text-ink"><AlertCircle className="mt-0.5 size-4 shrink-0 text-amber" /><p>No effective storage configuration was found. New storage charges cannot be assessed until a tariff is configured.</p></div>}
						{error && <div className="flex items-start gap-3 rounded-xl border border-carmine/25 bg-carmine/5 p-4 text-sm text-ink"><AlertCircle className="mt-0.5 size-4 shrink-0 text-carmine" /><div className="flex-1"><p className="font-semibold">Storage ledger could not be loaded</p><p className="mt-1 text-ink-soft">{error}</p></div><Button variant="outline" className="border-line" onClick={() => void loadRecords()}>Retry</Button></div>}

						<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
							<Metric label="Containers in storage" value={String(summary.containers_in_storage)} detail="Active terminal records" icon={Warehouse} />
							<Metric label="Overstay flagged" value={String(summary.overstay_flagged)} detail="According to daily ledger" tone="warning" icon={CalendarDays} />
							<Metric label="Escalated" value={String(summary.escalated)} detail="Configured escalation threshold" tone="critical" icon={ShieldAlert} />
							<Metric label="Outstanding accrual" value={formatCurrency(summary.amount_outstanding)} detail={`Accrued: ${formatCurrency(summary.accrued_amount)}`} tone="info" icon={Warehouse} />
						</div>

						<section className="overflow-hidden rounded-xl bg-paper ring-1 ring-line">
							<div className="flex flex-wrap items-center gap-2 border-b border-line bg-sand p-4">
								<div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search shipment, bill of lading, container, customer..." className="h-10 border-line bg-paper pl-9 text-ink" /></div>
								<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 rounded-md border border-line bg-paper px-3 text-sm text-ink"><option value="ALL">All statuses</option>{statuses.map((status) => <option key={status} value={status}>{status}</option>)}</select>
							</div>
							<div className="overflow-x-auto">
								<table className="w-full min-w-[850px] text-left text-sm">
									<thead className="border-b border-line bg-sand/60 text-[10px] uppercase tracking-[0.12em] text-ink-soft"><tr><th className="px-4 py-3 font-medium">Container / shipment</th><th className="px-4 py-3 font-medium">Storage</th><th className="px-4 py-3 font-medium">Chargeable days</th><th className="px-4 py-3 font-medium">Outstanding</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3"></th></tr></thead>
									<tbody className="divide-y divide-line">
										{loading && !records.length ? <tr><td colSpan={6} className="px-4 py-12 text-center text-sm text-ink-soft">Loading live storage records…</td></tr> : null}
										{!loading && !error && filteredRecords.length === 0 ? <tr><td colSpan={6} className="px-4 py-12 text-center text-sm text-ink-soft">{records.length ? "No records match these filters." : "No active containers are currently recorded in storage."}</td></tr> : null}
										{filteredRecords.map((record) => <tr key={record.id} className="transition-colors hover:bg-sand/40">
											<td className="px-4 py-3"><Button unstyled type="button" onClick={() => setSelectedId(record.id)} className="text-left"><span className="block font-mono text-xs font-semibold text-ink">{record.container_no}</span><span className="mt-1 block text-xs text-ink-soft">{record.shipment_reference || "No shipment reference"}</span></Button></td>
											<td className="px-4 py-3"><span className="block text-xs text-ink">{record.storage_location}</span><span className="mt-1 block text-[11px] text-ink-soft">Since {formatDate(record.storage_date)}</span></td>
											<td className="px-4 py-3 text-xs text-ink">{record.chargeable_days} days <span className="text-ink-soft">of {record.days_in_storage}</span></td>
											<td className="px-4 py-3 font-semibold text-ink">{formatCurrency(record.amount_outstanding, record.currency_code)}</td>
											<td className="px-4 py-3"><StatusBadge label={record.status} tone={statusTone(record.status)} /></td>
											<td className="px-4 py-3 text-right"><Button variant="ghost" size="sm" onClick={() => setSelectedId(record.id)} className="text-orange">Details <ArrowRight className="size-4" /></Button></td>
										</tr>)}
									</tbody>
								</table>
							</div>
						</section>

						<div className="flex items-start gap-3 rounded-xl border border-line bg-paper p-4">
							<ShieldAlert className="mt-0.5 size-4 shrink-0 text-orange" />
							<p className="text-xs leading-5 text-ink-soft">Accrued amounts come from the daily storage ledger and effective storage configuration. This register does not issue invoices or mark receipts settled. Use Finance for invoice issuance and payment reconciliation{storageConfiguration.effective_from ? `; current configuration effective ${formatDate(storageConfiguration.effective_from)}` : ""}.</p>
						</div>
					</>
				)}
			</div>
		</AppShell>
	);
}
