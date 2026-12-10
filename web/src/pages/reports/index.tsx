import { ArrowRight, FileSpreadsheet, ShieldCheck, Truck } from "lucide-react";
import { Link } from "@/components/router-link";
import { AppShell } from "@/components/auth-shell";

const reportModules = [
	{
		title: "Gate movement register",
		category: "Operations",
		desc: "Recorded gate decisions, vehicle and driver references, movement times, and gate lanes.",
		href: "/reports/operations",
		icon: Truck,
	},
	{
		title: "Invoice & receivables register",
		category: "Finance",
		desc: "Issued invoices with reconciled receipts and outstanding balances from the finance ledger.",
		href: "/reports/financial",
		icon: FileSpreadsheet,
	},
	{
		title: "Terminal examination register",
		category: "Compliance records",
		desc: "Examination schedules, assigned officers, recorded findings, and review status.",
		href: "/reports/compliance",
		icon: ShieldCheck,
	},
];

export default function ReportsIndexRoute() {
	return (
		<AppShell title="Reports & Analytics" eyebrow="Business Intelligence · Live registers">
			<div>
				<p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Current terminal records</p>
				<h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Reports directory</h2>
				<p className="mt-2 max-w-3xl text-sm leading-6 text-ink-soft">
					Each register reads saved application records when opened. Search the results and export the rows shown as CSV.
				</p>
			</div>

			<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
				{reportModules.map((module) => {
					const Icon = module.icon;
					return (
						<Link key={module.href} to={module.href} className="group rounded-xl bg-paper p-5 ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-orange/40 hover:shadow-sm">
							<div className="flex items-center justify-between">
								<span className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange-deep">{module.category}</span>
								<Icon className="size-5 text-ink-soft transition group-hover:text-orange-deep" />
							</div>
							<h3 className="mt-3 font-display text-lg font-bold text-ink">{module.title}</h3>
							<p className="mt-2 min-h-12 text-sm leading-6 text-ink-soft">{module.desc}</p>
							<div className="mt-4 flex items-center gap-1 text-xs font-semibold text-orange-deep">Open register <ArrowRight className="size-3.5 transition group-hover:translate-x-1" /></div>
						</Link>
					);
				})}
			</div>

			<div className="rounded-lg border border-line bg-sand/40 p-4 text-xs leading-5 text-ink-soft">
				<p className="font-semibold text-ink">Report delivery</p>
				<p className="mt-1">CSV downloads contain up to the 1,000 newest rows returned by each register. Recurring email delivery is not configured in this application.</p>
			</div>
		</AppShell>
	);
}
