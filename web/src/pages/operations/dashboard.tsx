import { useEffect, useMemo, useState } from "react";
import { Link } from "@/components/router-link";
import { AlertTriangle, ArrowRight, Boxes, CalendarDays, ClipboardCheck, Download, RefreshCw, Warehouse } from "lucide-react";
import { AppShell, Metric, WorkspacePageHeader } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { http, type Resp } from "@/lib/httpClient";

type Metrics = { cargo_in_terminal: number; yard_containers: number; warehouse_containers: number; active_holds: number; today_gate_appointments: number; open_examinations: number };
type Location = { id: string; code: string; name: string; kind: string; capacity: number | null; capacity_unit: string; occupied_units: number; available_units: number | null };
type Event = { id: string; category: string; action: string; entity_type?: string | null; entity_reference?: string | null; description?: string | null; created_at: string; actor?: string | null };
type Dashboard = { generated_at: string; metrics: Metrics; locations: Location[]; recent_events: Event[] };
const emptyMetrics: Metrics = { cargo_in_terminal: 0, yard_containers: 0, warehouse_containers: 0, active_holds: 0, today_gate_appointments: 0, open_examinations: 0 };

export default function OperationsDashboardRoute() {
	const [data, setData] = useState<Dashboard | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");
	const [kind, setKind] = useState("ALL");

	const load = async () => {
		setLoading(true); setError("");
		try {
			const response = await http.get("/operations/dashboard/");
			const payload = response.data as Resp;
			if (payload.error) throw new Error(typeof payload.data === "string" ? payload.data : "Could not load the operations summary.");
			const dashboard = payload.code as Dashboard;
			if (!dashboard || !dashboard.metrics || !Array.isArray(dashboard.locations)) throw new Error("The operations service returned an invalid response.");
			setData(dashboard);
		} catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load the operations summary."); }
		finally { setLoading(false); }
	};
	useEffect(() => { void load(); }, []);

	const locations = useMemo(() => data?.locations.filter((location) => kind === "ALL" || location.kind === kind) ?? [], [data, kind]);
	const metrics = data?.metrics ?? emptyMetrics;
	const exportCsv = () => {
		const csvRows = [["Code", "Location", "Type", "Occupied", "Capacity", "Unit"], ...locations.map((location) => [location.code, location.name, location.kind, location.occupied_units, location.capacity ?? "", location.capacity_unit])];
		const csv = csvRows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
		const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "trinu-terminal-locations.csv"; anchor.click(); URL.revokeObjectURL(url);
	};

	return <AppShell title="Operations control tower" eyebrow="Live terminal operations">
		<WorkspacePageHeader eyebrow="Terminal operations · Control tower" title="Live terminal control tower" detail="Current counts and recent events from shipment, inventory, gate, examination, and location records." meta={data?.generated_at ? <>Updated {new Date(data.generated_at).toLocaleString()}</> : undefined} actions={<>
			<Button variant="outline" onClick={exportCsv} disabled={!locations.length} className="border-line bg-paper text-ink"><Download className="size-4" /> Export locations</Button>
			<Button onClick={() => void load()} disabled={loading} className="bg-orange text-white hover:bg-orange-deep"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>
		</>} />
		{error && <div role="alert" className="rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}
		<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><Metric label="Containers in terminal" value={loading ? "—" : String(metrics.cargo_in_terminal)} detail="Received and not gated out" tone="success" icon={Boxes} /><Metric label="Yard positions" value={loading ? "—" : String(metrics.yard_containers)} detail="Containers in active yard locations" icon={Boxes} /><Metric label="Warehouse positions" value={loading ? "—" : String(metrics.warehouse_containers)} detail="Containers in active warehouse locations" icon={Warehouse} /><Metric label="Containers on hold" value={loading ? "—" : String(metrics.active_holds)} detail="Blocked by active hold records" tone="critical" icon={AlertTriangle} /><Metric label="Gate appointments today" value={loading ? "—" : String(metrics.today_gate_appointments)} detail="Confirmed, arrived, or in terminal" icon={CalendarDays} /><Metric label="Open examinations" value={loading ? "—" : String(metrics.open_examinations)} detail="Scheduled or awaiting completion" tone="warning" icon={ClipboardCheck} /></div>
		<div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
			<section className="rounded-xl bg-paper ring-1 ring-line"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5"><div><h3 className="font-display text-lg font-bold text-ink">Terminal locations</h3><p className="mt-1 text-sm text-ink-soft">Occupancy from current container assignments and configured TEU capacity.</p></div><select value={kind} onChange={(event) => setKind(event.target.value)} className="h-9 rounded-md border border-line bg-sand px-3 text-xs text-ink"><option value="ALL">All location types</option><option value="YARD">Yard</option><option value="WAREHOUSE">Warehouse</option><option value="RECEIVING">Receiving</option><option value="EXAMINATION_BAY">Examination bay</option></select></div><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead><tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft"><th className="px-4 py-3">Code / location</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Occupied</th><th className="px-4 py-3">Capacity</th><th className="px-4 py-3">Available</th></tr></thead><tbody className="divide-y divide-line">{locations.map((location) => <tr key={location.id} className="hover:bg-sand/60"><td className="px-4 py-3"><p className="font-mono text-xs font-semibold text-orange-deep">{location.code}</p><p className="mt-1 text-xs text-ink-soft">{location.name}</p></td><td className="px-4 py-3 text-xs text-ink-soft">{location.kind.replaceAll("_", " ")}</td><td className="px-4 py-3 font-mono text-xs text-ink">{location.occupied_units} {location.capacity_unit}</td><td className="px-4 py-3 font-mono text-xs text-ink">{location.capacity ?? "Not configured"}</td><td className="px-4 py-3 font-mono text-xs text-ink-soft">{location.available_units ?? "—"}</td></tr>)}</tbody></table></div>{loading && <div className="p-8 text-center text-sm text-ink-soft">Loading terminal locations…</div>}{!loading && !locations.length && <div className="p-8 text-center text-sm text-ink-soft">No active locations match this type.</div>}<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">{locations.length} configured active locations</div></section>
			<section className="rounded-xl bg-paper ring-1 ring-line"><div className="border-b border-line p-5"><h3 className="font-display text-lg font-bold text-ink">Recent operational events</h3><p className="mt-1 text-sm text-ink-soft">Latest changes recorded in the audit stream.</p></div><div className="divide-y divide-line">{data?.recent_events.map((event) => <article key={event.id} className="px-5 py-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-mono text-[10px] uppercase tracking-[0.12em] text-orange-deep">{event.category} · {event.action.replaceAll("_", " ")}</p><time className="font-mono text-[10px] text-ink-soft">{new Date(event.created_at).toLocaleString()}</time></div><p className="mt-2 text-sm font-medium text-ink">{event.description || `${event.entity_type || "Record"} ${event.entity_reference || "updated"}`}</p><p className="mt-1 text-xs text-ink-soft">{event.actor || "System"}{event.entity_reference ? ` · ${event.entity_reference}` : ""}</p></article>)}{!loading && !data?.recent_events.length && <div className="p-8 text-center text-sm text-ink-soft">No recent operational audit events.</div>}{loading && <div className="p-8 text-center text-sm text-ink-soft">Loading recent events…</div>}</div><div className="border-t border-line p-4"><Link to="/admin/audit" className="inline-flex items-center gap-2 text-sm font-medium text-orange-deep">Open audit log <ArrowRight className="size-4" /></Link></div></section>
		</div>
		<section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[["Manifest intake", "/operations/manifests"], ["Receiving", "/operations/receiving"], ["Inventory", "/operations/inventory"], ["Appointments", "/appointments/gate/all"], ["Yard", "/operations/yard"], ["Warehouse", "/operations/warehouse"], ["Examinations", "/operations/examinations"], ["Holds & exceptions", "/operations/holds"]].map(([label, href]) => <Link key={href} to={href} className="flex items-center justify-between rounded-xl bg-paper p-4 text-sm font-semibold text-ink ring-1 ring-line transition-colors hover:bg-sand">{label}<ArrowRight className="size-4 text-orange" /></Link>)}</section>
	</AppShell>;
}
