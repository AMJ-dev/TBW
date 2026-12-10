import { useEffect, useMemo, useState } from "react";
import { AppShell, Metric, StatusBadge, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";
import { MessageSquare, Search } from "lucide-react";
import { toast } from "sonner";

type EnquiryStatus = "NEW" | "IN_PROGRESS" | "RESPONDED" | "CLOSED";
type Enquiry = {
	id: string;
	reference: string;
	contact_name: string;
	company_name?: string | null;
	email: string;
	phone: string;
	enquiry_type: string;
	message: string;
	status: EnquiryStatus;
	created_at: string;
};
const states: EnquiryStatus[] = ["NEW", "IN_PROGRESS", "RESPONDED", "CLOSED"];

export default function AdminEnquiriesPage() {
	const [rows, setRows] = useState<Enquiry[]>([]);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState<string | null>(null);
	const [error, setError] = useState("");
	const [search, setSearch] = useState("");
	const [filter, setFilter] = useState<"ALL" | EnquiryStatus>("ALL");

	const load = async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/admin/enquiries/");
			const body = response.data as Resp;
			if (body.error) throw new Error(typeof body.data === "string" ? body.data : "Could not load enquiries.");
			const code = body.code as { enquiries?: Enquiry[] } | null;
			setRows(Array.isArray(code?.enquiries) ? code.enquiries : []);
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : "Could not load enquiries.");
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => { void load(); }, []);

	const filtered = useMemo(() => {
		const needle = search.trim().toLowerCase();
		return rows.filter((item) => (filter === "ALL" || item.status === filter) && (!needle || [item.reference, item.contact_name, item.company_name, item.email, item.phone, item.enquiry_type, item.message].some((part) => String(part ?? "").toLowerCase().includes(needle))));
	}, [rows, search, filter]);

	const updateStatus = async (item: Enquiry, next: EnquiryStatus) => {
		if (item.status === next) return;
		setSaving(item.id);
		const form = new FormData();
		form.set("id", item.id);
		form.set("status", next);
		try {
			const response = await http.post("/admin/enquiries/", form);
			const body = response.data as Resp;
			if (body.error) throw new Error(typeof body.data === "string" ? body.data : "Could not update enquiry.");
			setRows((current) => current.map((row) => row.id === item.id ? { ...row, status: next } : row));
			toast.success(`Enquiry ${item.reference} updated.`);
		} catch (reason) {
			toast.error(reason instanceof Error ? reason.message : "Could not update enquiry.");
		} finally {
			setSaving(null);
		}
	};

	return <AppShell title="Public enquiries" eyebrow="Administration">
		<div className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Customer communications</p><h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Public enquiry inbox</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-ink-soft">Review enquiries submitted through the public website and record their follow-up status.</p></div><Button variant="outline" onClick={() => void load()} disabled={loading}>Refresh</Button></div>
		<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="New" value={String(rows.filter((row) => row.status === "NEW").length)} detail="Awaiting review" icon={MessageSquare} tone="warning" /><Metric label="In progress" value={String(rows.filter((row) => row.status === "IN_PROGRESS").length)} detail="Being handled" icon={MessageSquare} /><Metric label="Responded" value={String(rows.filter((row) => row.status === "RESPONDED").length)} detail="Follow-up recorded" icon={MessageSquare} tone="success" /><Metric label="Closed" value={String(rows.filter((row) => row.status === "CLOSED").length)} detail="Completed enquiries" icon={MessageSquare} /></div>
		<section className="rounded-xl bg-paper ring-1 ring-line">
			<div className="flex flex-wrap items-center gap-2 border-b border-line p-4"><div className="relative min-w-[240px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search reference, contact, email, message..." className="h-10 border-line bg-sand pl-9 text-ink" /></div><select value={filter} onChange={(event) => setFilter(event.target.value as "ALL" | EnquiryStatus)} className="h-10 rounded-md border border-line bg-paper px-3 text-sm text-ink"><option value="ALL">All statuses</option>{states.map((state) => <option key={state} value={state}>{state.replaceAll("_", " ")}</option>)}</select></div>
			{error && <div role="alert" className="m-4 rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}
			{loading ? <div className="p-12 text-center text-sm text-ink-soft">Loading enquiries…</div> : <div className="divide-y divide-line">{filtered.map((item) => <article key={item.id} className="grid gap-4 p-5 lg:grid-cols-[1fr_auto]">
				<div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-mono text-sm font-semibold text-orange-deep">{item.reference}</h3><StatusBadge label={item.status.replaceAll("_", " ")} tone={statusTone(item.status)} /><span className="text-xs text-ink-soft">{new Date(item.created_at).toLocaleString()}</span></div><p className="mt-3 text-sm font-semibold text-ink">{item.contact_name}{item.company_name ? ` · ${item.company_name}` : ""}</p><p className="mt-1 text-xs text-ink-soft"><a href={`mailto:${item.email}`} className="hover:text-orange-deep">{item.email}</a> · {item.phone} · {item.enquiry_type}</p><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-ink">{item.message}</p></div>
				<div className="flex min-w-44 flex-col gap-2 lg:items-end"><label className="text-[10px] font-mono uppercase tracking-[0.12em] text-ink-soft">Follow-up status<select disabled={saving === item.id} value={item.status} onChange={(event) => void updateStatus(item, event.target.value as EnquiryStatus)} className="mt-1 h-10 w-full rounded-md border border-line bg-sand px-2 text-xs text-ink">{states.map((state) => <option key={state} value={state}>{state.replaceAll("_", " ")}</option>)}</select></label>{saving === item.id && <span className="text-[11px] text-ink-soft">Saving…</span>}</div>
			</article>)}{!filtered.length && <div className="p-12 text-center text-sm text-ink-soft">{rows.length ? "No enquiries match this filter." : "No public enquiries have been received."}</div>}</div>}
			<div className="border-t border-line px-4 py-3 font-mono text-[10px] text-ink-soft">Showing {filtered.length} of {rows.length} records · latest 500</div>
		</section>
	</AppShell>;
}
