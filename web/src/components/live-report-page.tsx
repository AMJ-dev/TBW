import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Download, FileSpreadsheet, RefreshCw, Search } from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell, WorkspacePageHeader } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type Scalar = string | number | boolean | null;
type ReportRow = Record<string, Scalar>;
type ReportSummary = { label: string; value: number | string; detail: string; format?: "currency"; tone: string };
type ReportPayload = {
	report: string;
	title: string;
	description: string;
	generated_at: string;
	row_limit: number;
	rows: ReportRow[];
	summary: ReportSummary[];
};

type ReportColumn = { key: string; label: string; format?: "currency" | "datetime" | "date" };

const columnsByReport: Record<string, ReportColumn[]> = {
	operations: [
		{ key: "movement_at", label: "Movement time", format: "datetime" },
		{ key: "direction", label: "Direction" },
		{ key: "decision", label: "Decision" },
		{ key: "vehicle_plate", label: "Vehicle" },
		{ key: "driver_name", label: "Driver" },
		{ key: "gate_lane_code", label: "Lane" },
		{ key: "appointment_date", label: "Appointment date", format: "date" },
		{ key: "reason", label: "Decision reason" },
	],
	financial: [
		{ key: "invoice_number", label: "Invoice" },
		{ key: "customer", label: "Customer" },
		{ key: "category", label: "Category" },
		{ key: "amount", label: "Invoiced", format: "currency" },
		{ key: "collected", label: "Reconciled", format: "currency" },
		{ key: "outstanding", label: "Outstanding", format: "currency" },
		{ key: "issued_at", label: "Issued", format: "date" },
		{ key: "due_at", label: "Due", format: "date" },
		{ key: "status", label: "Status" },
	],
	compliance: [
		{ key: "reference", label: "Examination reference" },
		{ key: "shipment_reference", label: "Shipment" },
		{ key: "container_no", label: "Container" },
		{ key: "bill_of_lading", label: "Bill of lading" },
		{ key: "examination_type", label: "Type" },
		{ key: "scheduled_date", label: "Scheduled date", format: "date" },
		{ key: "scheduled_time", label: "Time" },
		{ key: "officer", label: "Officer" },
		{ key: "status", label: "Status" },
		{ key: "findings", label: "Findings" },
	],
};

function csvCell(value: Scalar) {
	const text = String(value ?? "");
	const safe = /^[\s]*[=+@\-]/u.test(text) ? `'${text}` : text;
	return `"${safe.replaceAll('"', '""')}"`;
}

function displayValue(value: Scalar, format?: ReportColumn["format"]) {
	if (value === null || value === "") return "—";
	if (format === "currency") {
		return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(value) || 0);
	}
	if (format === "datetime" || format === "date") {
		const raw = String(value);
		const date = new Date(raw.includes("T") ? raw : raw.replace(" ", "T"));
		return Number.isNaN(date.getTime()) ? raw : date.toLocaleString("en-GB", format === "date" ? { day: "2-digit", month: "short", year: "numeric" } : { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
	}
	if (typeof value === "boolean") return value ? "Yes" : "No";
	return String(value);
}

function errorMessage(error: unknown) {
	const response = (error as { response?: { data?: Resp } })?.response?.data;
	if (typeof response?.message === "string") return response.message;
	if (typeof response?.data === "string") return response.data;
	return error instanceof Error ? error.message : "Could not load this report.";
}

export function LiveReportPage({ report, eyebrow }: { report: "operations" | "financial" | "compliance"; eyebrow: string }) {
	const [data, setData] = useState<ReportPayload | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [search, setSearch] = useState("");
	const columns = columnsByReport[report] ?? [];
	const reportLabel = `${report.charAt(0).toUpperCase()}${report.slice(1)}`;

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const request = new FormData();
			request.set("report", report);
			const response = await http.post("/reports/data/", request);
			const result = response.data as Resp;
			const payload = result.code as ReportPayload | null;
			if (result.error || !payload || !Array.isArray(payload.rows)) {
				throw new Error(typeof result.message === "string" ? result.message : "Could not load this report.");
			}
			setData(payload);
		} catch (requestError) {
			setData(null);
			setError(errorMessage(requestError));
		} finally {
			setLoading(false);
		}
	}, [report]);

	useEffect(() => { void load(); }, [load]);

	const filteredRows = useMemo(() => {
		const query = search.trim().toLowerCase();
		if (!query) return data?.rows ?? [];
		return (data?.rows ?? []).filter((row) => columns.some((column) => String(row[column.key] ?? "").toLowerCase().includes(query)));
	}, [columns, data?.rows, search]);

	const exportCsv = () => {
		if (!data || filteredRows.length === 0) {
			toast.error("There are no report rows to export.");
			return;
		}
		const rows = [
			columns.map((column) => csvCell(column.label)).join(","),
			...filteredRows.map((row) => columns.map((column) => csvCell(row[column.key] ?? null)).join(",")),
		];
		const url = URL.createObjectURL(new Blob(["\uFEFF", rows.join("\r\n")], { type: "text/csv;charset=utf-8" }));
		const anchor = document.createElement("a");
		anchor.href = url;
		anchor.download = `trinu-${report}-report-${new Date().toLocaleDateString("en-CA")}.csv`;
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	};

	return (
		<AppShell title={`${reportLabel} Reports`} eyebrow={eyebrow}>
			<WorkspacePageHeader
				eyebrow="Live register · Current application data"
				title={data?.title ?? `${reportLabel} report`}
				detail={data?.description ?? "This report reads current terminal records."}
				meta={data?.generated_at ? <>Generated {new Date(data.generated_at).toLocaleString()}</> : undefined}
				actions={<>
					<Link to="/reports"><Button variant="outline" className="border-line bg-paper text-ink"><ArrowLeft className="size-4" /> Reports directory</Button></Link>
					<Button variant="outline" className="border-line bg-paper" onClick={exportCsv} disabled={loading || filteredRows.length === 0}><Download className="size-4" /> Export CSV</Button>
					<Button variant="outline" className="border-line bg-paper" onClick={() => void load()} disabled={loading} aria-label="Refresh report"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button>
				</>}
			/>

			{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" disabled={loading} onClick={() => void load()}>{loading ? "Retrying…" : "Retry"}</Button></div>}

			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				{(data?.summary ?? []).map((item) => (
					<div key={item.label} className="rounded-xl bg-paper p-4 ring-1 ring-line">
						<p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">{item.label}</p>
						<p className={`mt-2 font-display text-xl font-bold ${item.tone === "critical" || item.tone === "warning" ? "text-coral" : item.tone === "success" ? "text-teal-deep" : "text-ink"}`}>
							{item.format === "currency" ? displayValue(item.value, "currency") : typeof item.value === "number" ? item.value.toLocaleString("en-NG") : item.value}
						</p>
						<p className="mt-1 text-xs text-ink-soft">{item.detail}</p>
					</div>
				))}
				{loading && Array.from({ length: 4 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-xl bg-sand" />)}
			</div>

			<section className="rounded-xl bg-paper ring-1 ring-line">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
					<div className="relative min-w-[260px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search this register..." className="h-10 border-line bg-sand pl-9 text-sm" /></div>
					<div className="inline-flex items-center gap-2 text-xs text-ink-soft"><FileSpreadsheet className="size-4" /> Latest {data?.row_limit ?? 1000} rows</div>
				</div>
				<div className="overflow-x-auto">
					<table className="w-full min-w-[900px] text-left text-sm">
						<thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">{columns.map((column) => <th key={column.key} className="px-4 py-3 font-medium">{column.label}</th>)}</tr></thead>
						<tbody className="divide-y divide-line">
							{!loading && filteredRows.map((row, index) => <tr key={String(row["id"] ?? index)} className="hover:bg-sand/50">{columns.map((column) => <td key={column.key} className={`max-w-xs px-4 py-3 text-xs ${column.format === "currency" ? "whitespace-nowrap font-mono" : ""}`} title={String(row[column.key] ?? "")}>
								{column.key === "status" || column.key === "decision" ? <span className={`rounded px-2 py-1 font-mono text-[10px] ${String(row[column.key]).toLowerCase().includes("reject") || String(row[column.key]).toLowerCase().includes("discrepancy") || String(row[column.key]).toLowerCase().includes("overdue") ? "bg-coral/10 text-coral" : "bg-sand text-ink"}`}>{displayValue(row[column.key] ?? null, column.format)}</span> : <span className="line-clamp-2 text-ink">{displayValue(row[column.key] ?? null, column.format)}</span>}
							</td>)}</tr>)}
							{loading && <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-sm text-ink-soft">Loading report data…</td></tr>}
							{!loading && !error && filteredRows.length === 0 && <tr><td colSpan={columns.length} className="px-4 py-12 text-center text-sm text-ink-soft">No records match this search.</td></tr>}
						</tbody>
					</table>
				</div>
				<div className="flex items-center justify-between border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft"><span>{filteredRows.length} of {data?.rows.length ?? 0} returned rows</span><span>Export contains the filtered rows shown above</span></div>
			</section>
		</AppShell>
	);
}
