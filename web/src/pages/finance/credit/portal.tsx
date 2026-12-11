import { useCallback, useEffect, useState } from "react";
import { Link } from "@/components/router-link";
import { ArrowRight, CreditCard, RefreshCw, ShieldCheck } from "lucide-react";
import { AppShell, Metric, StatusBadge, WorkspacePageHeader, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { http, type Resp } from "@/lib/httpClient";

type Application = {
	id: string;
	tier_name: string | null;
	requested_limit: number;
	paid_amount: number;
	pending_amount: number;
	balance_due: number;
	available_to_pay: number;
	status: string;
	created_at: string;
	reviewed_at: string | null;
	review_notes: string | null;
	payment_terms: string | null;
	repayment_due_at?: string | null;
	grace_period_days?: number;
	is_overdue?: boolean;
	days_overdue?: number;
	overdue_amount?: number;
};
type CreditPayload = { applications?: Application[] };

const money = (value: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(value);
const date = (value?: string | null) => {
	if (!value) return "—";
	const parsed = new Date(value.includes("T") ? value : `${value.slice(0, 10)}T00:00:00`);
	return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" });
};
const applicationStatusLabels: Record<string, string> = {
	PENDING_REVIEW: "Awaiting review",
	UNDER_REVIEW: "Under review",
	CHANGES_REQUESTED: "Changes requested",
	APPROVED: "Approved",
	REJECTED: "Not approved",
};
const applicationStatus = (status: string) => applicationStatusLabels[status] ?? status.replaceAll("_", " ");

export default function PortalCreditPage() {
	const [applications, setApplications] = useState<Application[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/portal/credit/");
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.message === "string" ? result.message : "Could not load credit applications.");
			const payload = (result.code ?? {}) as CreditPayload;
			setApplications(Array.isArray(payload.applications) ? payload.applications : []);
		} catch (reason) {
			setApplications([]);
			setError(reason instanceof Error ? reason.message : "Could not load credit applications.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { void load(); }, [load]);

	const approvedCount = applications.filter((application) => application.status === "APPROVED").length;
	const awaitingCount = applications.filter((application) => ["PENDING_REVIEW", "UNDER_REVIEW"].includes(application.status)).length;
	const hasApprovedApplication = approvedCount > 0;
	const latestApplication = applications[0];
	const applyLabel = latestApplication?.status === "CHANGES_REQUESTED"
		? "Submit a revised application"
		: "Apply for credit";

	return (
		<AppShell title="Credit applications" eyebrow="Organisation finance">
			<WorkspacePageHeader
				eyebrow="Credit applications · Requests and decisions"
				title="Your credit applications"
				detail="Track the status and outcome of every credit request submitted by your organisation."
				actions={<>
					<Button variant="outline" onClick={() => void load()} disabled={loading} aria-label="Refresh credit applications" className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /></Button>
					{awaitingCount === 0 && <Link to="/portal/credit/apply"><Button className="bg-orange text-white hover:bg-orange-deep"><ShieldCheck className="size-4" /> {applyLabel}</Button></Link>}
				</>}
			/>

			{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>{loading ? "Retrying…" : "Retry"}</Button></div>}

			<div className="grid gap-3 sm:grid-cols-3">
				<Metric label="Applications submitted" value={loading ? "…" : String(applications.length)} detail="All recorded requests" tone="info" icon={ShieldCheck} />
				<Metric label="Approved" value={loading ? "…" : String(approvedCount)} detail="Approved credit requests" tone="success" icon={CreditCard} />
				<Metric label="Awaiting a decision" value={loading ? "…" : String(awaitingCount)} detail="Pending or under review" tone={awaitingCount ? "warning" : "neutral"} icon={RefreshCw} />
			</div>

			<section className="rounded-2xl border border-line bg-paper shadow-[0_10px_32px_rgba(39,34,27,0.04)]">
				<div className="border-b border-line p-5"><h2 className="font-display text-lg font-bold text-ink">Application history</h2><p className="mt-1 text-xs text-ink-soft">Requested limits, finance decisions, and review notes.</p></div>
				{loading ? <p className="p-10 text-center text-sm text-ink-soft">Loading applications…</p> : applications.length ? <div className="divide-y divide-line">{applications.map((application) => <article key={application.id} className="p-5 sm:p-6">
					<div className="flex flex-wrap items-start justify-between gap-4">
						<div><p className="font-display text-base font-bold text-ink">{application.tier_name || "Credit application"}</p><p className="mt-1 text-xs text-ink-soft">Requested limit · {money(application.requested_limit)}</p>{application.status === "APPROVED" && <p className="mt-1 text-xs text-ink-soft">Paid · {money(application.paid_amount)} <span className="px-1 text-line">|</span> Balance due · <span className="font-semibold text-ink">{money(application.balance_due)}</span></p>}<p className="mt-1 text-xs text-ink-soft">Submitted {date(application.created_at)}{application.reviewed_at ? ` · Reviewed ${date(application.reviewed_at)}` : ""}</p>{application.status === "APPROVED" && application.repayment_due_at && <p className={`mt-2 text-xs font-semibold ${application.is_overdue ? "text-coral" : "text-ink-soft"}`}>Repayment due · {date(application.repayment_due_at)}{(application.grace_period_days ?? 0) > 0 ? ` · ${application.grace_period_days} grace days` : ""}</p>}{application.is_overdue && <p className="mt-1 text-xs font-semibold text-coral">Overdue by {application.days_overdue} {application.days_overdue === 1 ? "day" : "days"} · Amount overdue {money(application.overdue_amount ?? 0)}</p>}</div>
						<StatusBadge label={applicationStatus(application.status)} tone={statusTone(application.status)} />
					</div>
					{application.status === "APPROVED" && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-sand/55 p-4"><div><p className="text-xs font-semibold text-ink">This credit request was approved</p><p className="mt-1 text-xs leading-5 text-ink-soft">{application.balance_due <= 0 ? "This application has been paid in full." : application.pending_amount > 0 ? `Payment awaiting review · ${money(application.pending_amount)}.` : "Pay this approved credit application directly by bank transfer or card."}</p></div>{application.available_to_pay > 0 && <Link to={`/portal/payments/remittance/${application.id}`}><Button size="sm" className="bg-orange text-white hover:bg-orange-deep">Make a payment <ArrowRight className="size-3.5" /></Button></Link>}</div>}
					{application.payment_terms && <p className="mt-3 text-xs text-ink-soft">{application.status === "APPROVED" ? "Approved" : "Requested"} terms · {application.payment_terms}</p>}
					{application.review_notes && <p className="mt-3 rounded-lg bg-sand p-3 text-xs leading-5 text-ink-soft">Finance review: {application.review_notes}</p>}
				</article>)}</div> : !error && <div className="p-10 text-center"><ShieldCheck className="mx-auto size-8 text-ink-soft" /><p className="mt-3 font-display text-base font-bold text-ink">No credit applications yet</p><p className="mt-1 text-sm text-ink-soft">Submit a request to have a facility reviewed by the finance team.</p>{<Link to="/portal/credit/apply"><Button className="mt-4 bg-orange text-white hover:bg-orange-deep"><ShieldCheck className="size-4" /> Apply for credit</Button></Link>}</div>}
			</section>
		</AppShell>
	);
}
