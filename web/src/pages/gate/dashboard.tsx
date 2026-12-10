import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, Boxes, CalendarClock, ClipboardCheck, Download, Grid2X2, RefreshCw, Warehouse } from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { http, type Resp } from "@/lib/httpClient";

type LocationRecord = {
	id: string;
	code: string;
	name: string;
	kind: string;
	capacity: number | null;
	capacity_unit: string | null;
	occupied_units: number;
	available_units: number | null;
};

type ActivityRecord = {
	id: string;
	category: string;
	action: string;
	entity_type: string | null;
	entity_reference: string | null;
	description: string | null;
	created_at: string;
	actor: string | null;
};

type GateDashboardData = {
	generated_at: string;
	metrics: {
		cargo_in_terminal: number;
		yard_containers: number;
		warehouse_containers: number;
		active_holds: number;
		today_gate_appointments: number;
		open_examinations: number;
	};
	locations: LocationRecord[];
	recent_events: ActivityRecord[];
};

const formatDate = (value: string) => {
	const date = new Date(value.includes("T") ? value : value.replace(" ", "T"));
	return Number.isNaN(date.getTime()) ? value : date.toLocaleString("en-NG", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
};

const exportLocations = (locations: LocationRecord[]) => {
	if (!locations.length) return;
	const columns = ["Location", "Code", "Kind", "Capacity", "Capacity unit", "Occupied units", "Available units"];
	const rows = locations.map((location) => [location.name, location.code, location.kind, location.capacity, location.capacity_unit, location.occupied_units, location.available_units]);
	const csv = [columns, ...rows].map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
	const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = `trinu-terminal-locations-${new Date().toLocaleDateString("en-CA")}.csv`;
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export default function GateDashboardRoute() {
	const [data, setData] = useState<GateDashboardData | null>(null);
	const [selectedLocation, setSelectedLocation] = useState<LocationRecord | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/operations/dashboard/");
			const result = response.data as Resp;
			if (result.error || !result.code) {
				throw new Error(typeof result.message === "string" ? result.message : "Could not load terminal operations data.");
			}
			setData(result.code as GateDashboardData);
		} catch (reason) {
			setData(null);
			setError(reason instanceof Error ? reason.message : "Could not load terminal operations data.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { void load(); }, [load]);

	return (
		<AppShell title="Gate Dashboard" eyebrow="Yard · Warehouse · Gate">
			<WorkspacePageHeader
				eyebrow="Gate operations · Live overview"
				title="Terminal footprint & gate readiness"
				detail="Live cargo, location capacity, gate appointment, and examination totals from the operations ledger."
				meta={data?.generated_at ? <>Updated {formatDate(data.generated_at)}</> : undefined}
				actions={<>
					<Button variant="outline" className="border-line bg-paper text-ink" onClick={() => exportLocations(data?.locations ?? [])} disabled={!data?.locations.length}><Download className="size-4" /> Export locations</Button>
					<Button variant="outline" className="border-line bg-paper text-ink" onClick={() => void load()} disabled={loading} aria-label="Refresh gate dashboard"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button>
				</>}
			/>

			{error && <div role="alert" className="rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}

			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
				<Metric label="Cargo in Terminal" value={loading ? "…" : (data?.metrics.cargo_in_terminal ?? 0).toLocaleString()} detail="Received, not gated out" tone="info" icon={Boxes} />
				<Metric label="Containers in Yard" value={loading ? "…" : (data?.metrics.yard_containers ?? 0).toLocaleString()} detail="In active yard locations" icon={Grid2X2} />
				<Metric label="Warehouse Containers" value={loading ? "…" : (data?.metrics.warehouse_containers ?? 0).toLocaleString()} detail="In active warehouse locations" icon={Warehouse} />
				<Metric label="Active Holds" value={loading ? "…" : (data?.metrics.active_holds ?? 0).toLocaleString()} detail="Containers with an unreleased hold" tone={(data?.metrics.active_holds ?? 0) ? "critical" : "success"} icon={AlertTriangle} />
				<Metric label="Today's Gate Appointments" value={loading ? "…" : (data?.metrics.today_gate_appointments ?? 0).toLocaleString()} detail="Confirmed, arrived, or in terminal" tone="info" icon={CalendarClock} />
				<Metric label="Open Examinations" value={loading ? "…" : (data?.metrics.open_examinations ?? 0).toLocaleString()} detail="Awaiting completion or review" tone="warning" icon={ClipboardCheck} />
			</div>

			<div className="grid gap-6 xl:grid-cols-12">
				<section className="rounded-xl bg-paper p-5 ring-1 ring-line xl:col-span-7">
					<div className="mb-4 flex flex-wrap items-center justify-between gap-3">
						<div><h3 className="font-display text-base font-bold text-ink">Active yard & warehouse locations</h3><p className="mt-1 text-xs text-ink-soft">Occupied and available capacity from registered terminal locations.</p></div>
						<span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">{data?.locations.length ?? 0} locations</span>
					</div>
					{loading ? <p className="py-10 text-center text-sm text-ink-soft">Loading terminal locations…</p> : data?.locations.length ? (
						<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
							{data.locations.map((location) => {
								const occupancy = location.capacity && location.capacity > 0 ? Math.min(100, location.occupied_units / location.capacity * 100) : null;
								return (
									<Button unstyled key={location.id} type="button" onClick={() => setSelectedLocation(location)} aria-pressed={selectedLocation?.id === location.id} className={`rounded-lg p-3 text-left ring-1 transition hover:ring-orange/50 ${selectedLocation?.id === location.id ? "bg-orange/5 ring-orange/40" : "bg-sand/50 ring-line"}`}>
										<div className="flex items-start justify-between gap-2"><div><p className="font-mono text-[10px] uppercase text-ink-soft">{location.kind.replaceAll("_", " ")}</p><p className="mt-1 font-semibold text-ink">{location.name}</p></div><span className="rounded bg-paper px-2 py-1 font-mono text-[10px] text-ink-soft">{location.code}</span></div>
										<div className="mt-3 flex items-center justify-between text-[11px]"><span className="text-ink-soft">Occupied</span><span className="font-mono font-semibold text-ink">{location.occupied_units.toLocaleString()}{location.capacity_unit ? ` ${location.capacity_unit}` : ""}</span></div>
										{occupancy !== null && <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-paper"><div className="h-full rounded-full bg-orange" style={{ width: `${occupancy}%` }} /></div>}
										<p className="mt-1 text-right font-mono text-[10px] text-ink-soft">{location.capacity === null ? "Capacity not set" : `${location.occupied_units.toLocaleString()} / ${location.capacity.toLocaleString()} ${location.capacity_unit ?? "units"}`}</p>
									</Button>
								);
							})}
						</div>
					) : <p className="rounded-lg bg-sand/50 px-4 py-10 text-center text-sm text-ink-soft">No active terminal locations are configured.</p>}
					{selectedLocation && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-sand/50 p-4"><div><p className="font-semibold text-ink">{selectedLocation.name} · {selectedLocation.code}</p><p className="mt-1 text-xs text-ink-soft">{selectedLocation.available_units === null ? "Available capacity is not configured." : `${selectedLocation.available_units.toLocaleString()} ${selectedLocation.capacity_unit ?? "units"} available.`}</p></div><StatusBadge label={selectedLocation.kind.replaceAll("_", " ")} tone="info" /></div>}
				</section>

				<section className="rounded-xl bg-paper p-5 ring-1 ring-line xl:col-span-5">
					<div className="flex items-center justify-between border-b border-line pb-4"><div><h3 className="font-display text-base font-bold text-ink">Recent terminal activity</h3><p className="text-xs text-ink-soft">Latest operational activity log entries</p></div><Activity className="size-4 text-orange-deep" /></div>
					{loading ? <p className="py-8 text-center text-sm text-ink-soft">Loading activity…</p> : data?.recent_events.length ? (
						<div className="divide-y divide-line">
							{data.recent_events.map((event) => <article key={event.id} className="py-3"><div className="flex items-start justify-between gap-2"><p className="text-xs font-semibold text-ink">{event.description || `${event.category} · ${event.action.replaceAll("_", " ")}`}</p><StatusBadge label={event.category} tone={statusTone(event.category)} /></div><p className="mt-1 text-[11px] text-ink-soft">{[event.entity_type, event.entity_reference, event.actor].filter(Boolean).join(" · ") || event.action.replaceAll("_", " ")}</p><time className="mt-1 block font-mono text-[10px] text-ink-soft">{formatDate(event.created_at)}</time></article>)}
						</div>
					) : <p className="py-8 text-center text-sm text-ink-soft">No terminal activity has been recorded.</p>}
					<div className="mt-4 border-t border-line pt-4"><Link to="/reports/operations" className="text-xs font-semibold text-orange-deep hover:underline">Open gate movement register →</Link></div>
				</section>
			</div>
		</AppShell>
	);
}
