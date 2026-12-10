import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowRight, Building2, RefreshCw, Server, Settings, ShieldCheck, Users } from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell, Metric, WorkspacePageHeader } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { http, type Resp } from "@/lib/httpClient";

type AdminOverview = {
	users: { total: number; active: number; pending: number };
	organisations: { total: number; verified: number; pending: number };
	system_access_groups: number;
	audit_events: number;
};

type AdminModule = {
	title: string;
	desc: string;
	href: string;
	icon: typeof Users;
	stat: (overview: AdminOverview | null) => string;
};

const formatCount = (value: unknown): string => {
	const count = typeof value === "number" ? value : Number(value);
	return Number.isFinite(count) ? count.toLocaleString() : "—";
};

const adminModules: AdminModule[] = [
	{
		title: "User Management",
		desc: "Review operator accounts, licensed agents, and account status.",
		href: "/admin/users",
		icon: Users,
		stat: (overview) => overview ? `${formatCount(overview.users?.active)} active · ${formatCount(overview.users?.total)} total` : "Live account directory",
	},
	{
		title: "Access Groups",
		desc: "Assign page and action access to terminal staff.",
		href: "/admin/access-control",
		icon: ShieldCheck,
		stat: (overview) => overview ? `${formatCount(overview.system_access_groups)} groups configured` : "Page and action access",
	},
	{
		title: "Partner Organisations",
		desc: "Review registered organisations and their verification status.",
		href: "/admin/organisations",
		icon: Building2,
		stat: (overview) => overview ? `${formatCount(overview.organisations?.verified)} verified · ${formatCount(overview.organisations?.total)} total` : "Organisation registry",
	},
	{
		title: "System Configuration",
		desc: "Manage terminal, finance, gate, security, and integration settings.",
		href: "/admin/configuration",
		icon: Settings,
		stat: () => "Operational settings",
	},
	{
		title: "Security & Audit Trail",
		desc: "Review recorded system changes and operational decisions.",
		href: "/admin/audit",
		icon: Activity,
		stat: (overview) => overview ? `${formatCount(overview.audit_events)} recorded events` : "Audit register",
	},
];

export default function AdminRoute() {
	const [overview, setOverview] = useState<AdminOverview | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/admin/overview/");
			const result = response.data as Resp;
			if (result.error || !result.code) {
				throw new Error(typeof result.message === "string" ? result.message : "Could not load the administration overview.");
			}
			setOverview(result.code as AdminOverview);
		} catch (reason) {
			setOverview(null);
			setError(reason instanceof Error ? reason.message : "Could not load the administration overview.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { void load(); }, [load]);

	return (
		<AppShell title="Administration" eyebrow="System Governance & Security">
			<WorkspacePageHeader
				eyebrow="Administration · Access & configuration"
				title="Governance, security & access management"
				detail="Manage system access, organisation verification, operating settings, and audit records."
				actions={<Button variant="outline" onClick={() => void load()} disabled={loading} className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>}
			/>

			{error && <div role="alert" className="rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}

			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
				<Metric label="User Accounts" value={overview ? formatCount(overview.users?.total) : loading ? "…" : "—"} detail={overview ? `${formatCount(overview.users?.active)} active · ${formatCount(overview.users?.pending)} pending` : "Current account directory"} tone="info" icon={Users} />
				<Metric label="Organisations" value={overview ? formatCount(overview.organisations?.total) : loading ? "…" : "—"} detail={overview ? `${formatCount(overview.organisations?.verified)} verified · ${formatCount(overview.organisations?.pending)} pending` : "Current organisation registry"} tone="success" icon={Building2} />
				<Metric label="Access Groups" value={overview ? formatCount(overview.system_access_groups) : loading ? "…" : "—"} detail="Configured page and action access groups" tone="info" icon={ShieldCheck} />
				<Metric label="Audit Events" value={overview ? formatCount(overview.audit_events) : loading ? "…" : "—"} detail="Recorded activity log entries" tone="neutral" icon={Server} />
			</div>

			<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
				{adminModules.map((module) => {
					const Icon = module.icon;
					return (
						<div key={module.title} className="flex flex-col justify-between rounded-xl bg-paper p-6 ring-1 ring-line transition-all hover:-translate-y-0.5 hover:shadow-lg">
							<div>
								<div className="flex items-center justify-between">
									<div className="grid size-10 place-items-center rounded-lg bg-orange/10 text-orange-deep"><Icon className="size-5" /></div>
								</div>
								<h3 className="mt-4 font-display text-lg font-bold text-ink">{module.title}</h3>
								<p className="mt-2 text-xs leading-5 text-ink-soft">{module.desc}</p>
							</div>
							<div className="mt-6 flex items-center justify-between border-t border-line pt-4">
								<span className="font-mono text-xs text-ink-soft">{module.stat(overview)}</span>
								<Link to={module.href}><Button size="sm" className="bg-orange text-white hover:bg-orange-deep">Open <ArrowRight className="ml-1 size-3.5" /></Button></Link>
							</div>
						</div>
					);
				})}
			</div>
		</AppShell>
	);
}
