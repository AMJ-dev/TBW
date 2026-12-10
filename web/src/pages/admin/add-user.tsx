import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@/components/router-link";
import { useNavigate } from "react-router-dom";
import {
	ArrowLeft,
	ArrowRight,
	Building2,
	CheckCircle2,
	ShieldCheck,
	UserPlus,
	UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, StatusBadge, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";
import { cn } from "@/lib/utils";

type AccountType = "organisation" | "system";

interface OrgOption {
	id: string;
	name: string;
	status?: string;
	type?: string;
}

const accountTypeMeta: Record<
	AccountType,
	{ title: string; detail: string; icon: typeof Building2 }
> = {
	organisation: {
		title: "Organisation user",
		detail:
			"Belongs to an existing organisation on the platform. Page access is assigned through one access group.",
		icon: Building2,
	},
	system: {
		title: "System user",
		detail:
			"TRÏNŪ internal user with platform-wide scope. Reserved for terminal staff and administrators.",
		icon: ShieldCheck,
	},
};

const statusLabel: Record<string, string> = {
	pending: "Pending",
	under_review: "Under review",
	verified: "Verified",
	rejected: "Rejected",
	suspended: "Suspended",
	approved: "Approved",
};

export default function AdminAddUsersPage() {
	const navigate = useNavigate();

	const [step, setStep] = useState<"form" | "review">("form");

	const [accountType, setAccountType] = useState<AccountType>("organisation");
	const [fullName, setFullName] = useState("");
	const [email, setEmail] = useState("");
	const [phone, setPhone] = useState("");
	const [jobTitle, setJobTitle] = useState("");
	const [isSystemAdmin, setIsSystemAdmin] = useState(false);

	const [orgId, setOrgId] = useState("");

	const [orgs, setOrgs] = useState<OrgOption[]>([]);
	const [orgsLoading, setOrgsLoading] = useState(false);
	const [orgsError, setOrgsError] = useState("");

	const [sending, setSending] = useState(false);

	const fetchOrgs = async () => {
		setOrgsLoading(true);
		setOrgsError("");
		try {
			const res = await http.get("admin/organizations/");
			const resp: Resp = res.data;
			if (resp.error) {
				setOrgsError(resp.data || "Could not load organisations.");
				setOrgs([]);
				return;
			}
			const payload: any = resp.code ?? {};
			const list: any[] = Array.isArray(payload)
				? payload
				: Array.isArray(payload.results)
				? payload.results
				: Array.isArray(payload.organizations)
				? payload.organizations
				: [];
			setOrgs(
				list.map((o) => ({
					id: o.id,
					name: o.name ?? o.organisation_name ?? "—",
					status: o.status ?? o.verification_status,
					type: o.org_type ?? o.type ?? o.organisation_type,
				}))
			);
		} catch (err: any) {
			setOrgsError(
				err?.response?.data?.message || "Could not load organisations."
			);
			setOrgs([]);
		} finally {
			setOrgsLoading(false);
		}
	};

	useEffect(() => {
		void fetchOrgs();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const selectedOrg = orgs.find((o) => o.id === orgId) ?? null;

	const canContinue =
		accountType === "organisation"
			? fullName.trim() && email.trim() && phone.trim() && orgId
			: fullName.trim() && email.trim() && phone.trim();

	const handleReview = (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		if (!canContinue) {
			toast.error("Please complete all required fields.");
			return;
		}
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
			toast.error("Enter a valid email address.");
			return;
		}
		setStep("review");
	};

	const handleSendInvite = async () => {
		if (sending) return;
		setSending(true);
		try {
			interface InvitePayload {
				account_type: "system" | "organisation";
				full_name: string;
				email: string;
				phone: string;
				is_system_admin?: boolean;
				organisation_id?: string;
				job_title?: string;
			}
 
			const payload: InvitePayload = {
				account_type: accountType,
				full_name: fullName.trim(),
				email: email.trim().toLowerCase(),
				phone: phone.trim(),
				is_system_admin: accountType === "system" && isSystemAdmin,
			};
			if (accountType === "organisation") {
				payload.organisation_id = orgId;
				if (jobTitle.trim()) payload.job_title = jobTitle.trim();
			}

			const res = await http.post("admin/users/invite/", payload);
			const resp: Resp = res.data;
			if (resp.error) {
				toast.error(resp.data || "Could not send the invite.");
				return;
			}
			toast.success(`Invite sent to ${email.trim()}.`);
			navigate("/admin/users");
		} catch (err: any) {
			toast.error(err?.response?.data?.message || "Could not send the invite.");
		} finally {
			setSending(false);
		}
	};

	return (
		<AppShell title="Add user" eyebrow="Administration · Identity Management">
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div className="min-w-0">
					<Link
						to="/admin/users"
						className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft hover:text-orange"
					>
						<ArrowLeft className="size-3.5" />
						Back to users
					</Link>
					<h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
						Invite a new user
					</h2>
					<p className="mt-2 max-w-2xl text-sm leading-6 text-ink-soft">
						The invited user completes registration and sets their password.
						Assign their page access through one access group after the invite.
					</p>
				</div>
			</div>

			<div className="grid gap-6 lg:grid-cols-[1.4fr_.6fr] lg:items-start">
				{step === "form" ? (
					<form
						onSubmit={handleReview}
						className="space-y-5 rounded-2xl bg-paper p-5 ring-1 ring-line sm:p-6"
					>
						<div>
							<p className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
								Account type
							</p>
							<div className="mt-3 grid gap-2 sm:grid-cols-2">
								{(Object.keys(accountTypeMeta) as AccountType[]).map((key) => {
									const meta = accountTypeMeta[key];
									const Icon = meta.icon;
									const active = accountType === key;
									return (
										<Button unstyled
											key={key}
											type="button"
							onClick={() => { setAccountType(key); if (key !== "system") setIsSystemAdmin(false); }}
											className={cn(
												"rounded-xl border p-4 text-left transition-colors",
												active
													? "border-orange bg-orange/5 ring-1 ring-orange/30"
													: "border-line bg-sand hover:bg-sand-2"
											)}
										>
											<div className="flex items-center gap-2">
												<Icon
													className={cn(
														"size-4",
														active ? "text-orange-deep" : "text-ink-soft"
													)}
												/>
												<p className="text-[13px] font-semibold text-ink">
													{meta.title}
												</p>
											</div>
											<p className="mt-2 text-[11px] leading-5 text-ink-soft">
												{meta.detail}
											</p>
										</Button>
									);
								})}
							</div>
						</div>

						<div className="grid gap-4 sm:grid-cols-2">
							<label className="block sm:col-span-2">
								<span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
									Full name <span className="text-coral">*</span>
								</span>
								<Input
									required
									value={fullName}
									onChange={(e) => setFullName(e.target.value)}
									placeholder="e.g. Tunde Lawal"
									className="mt-1.5 h-11 border-line bg-sand text-ink"
								/>
							</label>

							<label className="block">
								<span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
									Work email <span className="text-coral">*</span>
								</span>
								<Input
									required
									type="email"
									value={email}
									onChange={(e) => setEmail(e.target.value)}
									placeholder="e.g. tunde@atlantictrade.com"
									className="mt-1.5 h-11 border-line bg-sand text-ink"
								/>
							</label>

							<label className="block">
								<span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
									Phone <span className="text-coral">*</span>
								</span>
								<Input
									required
									value={phone}
									onChange={(e) => setPhone(e.target.value)}
									placeholder="e.g. +234 803 000 0000"
									className="mt-1.5 h-11 border-line bg-sand font-mono text-ink"
								/>
							</label>
						</div>

						{accountType === "organisation" && (
							<>
								<label className="block">
									<span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
										Organisation <span className="text-coral">*</span>
									</span>
									{orgsLoading ? (
										<div className="mt-2 flex items-center gap-2 text-[12px] text-ink-soft">
											<span className="size-3.5 animate-spin rounded-full border-2 border-orange/25 border-t-orange" />
											Loading organisations…
										</div>
									) : orgsError ? (
										<div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-coral">
											{orgsError}
											<Button unstyled
												type="button"
												onClick={() => void fetchOrgs()}
												className="font-semibold underline"
											>
												Retry
											</Button>
										</div>
									) : (
										<select
											required
											value={orgId}
											onChange={(e) => setOrgId(e.target.value)}
											className="mt-1.5 h-11 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink outline-none"
										>
											<option value="">Select an organisation…</option>
											{orgs.map((o) => (
												<option key={o.id} value={o.id}>
													{o.name}
													{o.status && o.status !== "verified"
														? ` · ${statusLabel[o.status] ?? o.status}`
														: ""}
												</option>
											))}
										</select>
									)}
								</label>

								<label className="block">
									<span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
										Job title
									</span>
									<Input
										value={jobTitle}
										onChange={(e) => setJobTitle(e.target.value)}
										placeholder="e.g. Clearing Agent, Operations Lead"
										className="mt-1.5 h-11 border-line bg-sand text-ink"
									/>
								</label>
							</>
						)}

						{accountType === "system" && (
							<label className="flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-paper p-4">
								<input type="checkbox" checked={isSystemAdmin} onChange={(event) => setIsSystemAdmin(event.target.checked)} className="mt-0.5 accent-orange" />
								<span><span className="block text-sm font-semibold text-ink">Make this user a Trinu administrator</span><span className="mt-1 block text-xs leading-5 text-ink-soft">Administrators can access every page and action and cannot be assigned to an access group.</span></span>
							</label>
						)}

						<div className="rounded-xl border border-orange/20 bg-orange/5 p-4">
							<p className="text-[13px] font-semibold text-ink">Access is managed with groups</p>
							<p className="mt-1 text-[12px] leading-5 text-ink-soft">After sending the invitation, assign the user to one access group in Access Control. Non-administrator accounts stay restricted until a group is assigned.</p>
						</div>

						<div className="rounded-xl bg-sand p-4 ring-1 ring-line">
							<div className="flex items-start gap-3">
								<ShieldCheck className="mt-0.5 size-4 shrink-0 text-orange" />
								<div>
									<p className="text-[13px] font-semibold text-ink">
										What happens next
									</p>
									<p className="mt-1 text-[12px] leading-5 text-ink-soft">
										We'll email {email.trim() || "the user"} an invite link.
										They set their own password, verify their email and
										phone, then become active. You can revoke access at any
										time from the users page.
									</p>
								</div>
							</div>
						</div>

						<div className="flex items-center justify-end gap-2 border-t border-line pt-4">
							<Button
								type="button"
								variant="outline"
								onClick={() => navigate("/admin/users")}
								className="border-line bg-paper text-ink hover:bg-sand"
							>
								Cancel
							</Button>
							<Button
								type="submit"
								disabled={!canContinue}
								className="bg-orange text-white hover:bg-orange-deep disabled:opacity-60"
							>
								Review invite
								<ArrowRight className="size-4" />
							</Button>
						</div>
					</form>
				) : (
					<div className="space-y-5 rounded-2xl bg-paper p-5 ring-1 ring-line sm:p-6">
						<div>
							<p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">
								Review
							</p>
							<p className="mt-1 text-[13px] leading-6 text-ink-soft">
								Confirm the details below before sending the invite.
							</p>
						</div>

						<dl className="grid gap-4 sm:grid-cols-2">
							<ReviewField
								label="Account type"
								value={
									accountType === "organisation"
										? "Organisation user"
										: "System user"
								}
							/>
							<ReviewField label="Full name" value={fullName.trim()} />
							<ReviewField label="Email" value={email.trim()} mono />
							<ReviewField label="Phone" value={phone.trim()} mono />
							{accountType === "organisation" && (
								<>
									<ReviewField
										label="Organisation"
										value={selectedOrg?.name ?? "—"}
									/>
									<ReviewField
										label="Job title"
										value={jobTitle.trim() || "—"}
									/>
								</>
							)}
			<ReviewField
				label={accountType === "system" && isSystemAdmin ? "Administrator access" : "Page access"}
				value={accountType === "system" && isSystemAdmin ? "Full Trinu administrator" : "Assign an access group after sending the invite"}
			/>
						</dl>

						<div className="rounded-xl bg-orange/5 p-4 ring-1 ring-orange/20">
							<div className="flex items-start gap-3">
								<ShieldCheck className="mt-0.5 size-4 shrink-0 text-orange-deep" />
								<div>
									<p className="text-[13px] font-semibold text-ink">
										Invite email
									</p>
									<p className="mt-1 text-[12px] leading-5 text-ink-soft">
										An invite will be sent to{" "}
										<span className="font-mono text-ink">
											{email.trim()}
										</span>
										. The invite expires in 72 hours. You can resend from
										the users page if it lapses.
									</p>
								</div>
							</div>
						</div>

						<div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
							<Button
								type="button"
								variant="ghost"
								onClick={() => setStep("form")}
								disabled={sending}
								className="text-ink-soft"
							>
								Back
							</Button>
							<div className="flex gap-2">
								<Button
									type="button"
									variant="outline"
									onClick={() => navigate("/admin/users")}
									disabled={sending}
									className="border-line bg-paper text-ink hover:bg-sand"
								>
									Cancel
								</Button>
								<Button
									type="button"
									onClick={handleSendInvite}
									disabled={sending}
									className="bg-orange text-white hover:bg-orange-deep disabled:opacity-60"
								>
									<UserPlus className="size-4" />
									{sending ? "Sending invite…" : "Send invite"}
								</Button>
							</div>
						</div>
					</div>
				)}

				<aside className="space-y-4 lg:sticky lg:top-20">
					<div className="rounded-2xl bg-slate p-5 text-sand ring-1 ring-slate">
						<div className="flex items-center gap-2">
							<ShieldCheck className="size-4 text-orange" />
							<p className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange">
								Access control
							</p>
						</div>
						<p className="mt-3 text-[13px] leading-6 text-sand/90">
							Only administrators can invite users. The invited user never
							sees your password, and you never set theirs. Page access is
							managed through one assigned access group.
						</p>
						<div className="mt-4 space-y-3">
							<StatusRow
								icon={UsersRound}
								label="Account type"
								value={
									accountType === "organisation"
										? "Organisation"
										: "System"
								}
								tone="info"
							/>
							<StatusRow
								icon={Building2}
								label="Organisation"
								value={selectedOrg?.name ?? "Not selected"}
								tone={selectedOrg ? "success" : "warning"}
							/>
							<StatusRow
								icon={ShieldCheck}
								label="Access"
								value={accountType === "system" && isSystemAdmin ? "Administrator" : "Access group pending"}
								tone={accountType === "system" && isSystemAdmin ? "success" : "warning"}
							/>
						</div>
					</div>

					<div className="rounded-2xl bg-paper p-5 ring-1 ring-line">
						<div className="flex items-center gap-2">
							<CheckCircle2 className="size-4 text-orange" />
							<p className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange">
								Invite flow
							</p>
						</div>
						<ol className="mt-3 space-y-2.5 text-[12px] leading-5 text-ink-soft">
							<li className="flex gap-2">
								<span className="mt-1 size-1.5 shrink-0 rounded-full bg-orange" />
								Admin sends invite from this page.
							</li>
							<li className="flex gap-2">
								<span className="mt-1 size-1.5 shrink-0 rounded-full bg-orange" />
								User receives an email with a signed invite link.
							</li>
							<li className="flex gap-2">
								<span className="mt-1 size-1.5 shrink-0 rounded-full bg-orange" />
								User sets their own password and verifies email + phone.
							</li>
							<li className="flex gap-2">
								<span className="mt-1 size-1.5 shrink-0 rounded-full bg-orange" />
								Account becomes active after verification. Assign an access group before the user enters the workspace.
							</li>
							<li className="flex gap-2">
								<span className="mt-1 size-1.5 shrink-0 rounded-full bg-orange" />
								Admin can suspend or revoke from the users page.
							</li>
						</ol>
					</div>
				</aside>
			</div>
		</AppShell>
	);
}

function ReviewField({
	label,
	value,
	mono,
}: {
	label: string;
	value: string;
	mono?: boolean;
}) {
	return (
		<div>
			<dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
				{label}
			</dt>
			<dd
				className={cn(
					"mt-1.5 text-[13px] text-ink",
					mono ? "font-mono" : "font-medium"
				)}
			>
				{value}
			</dd>
		</div>
	);
}

function StatusRow({
	icon: Icon,
	label,
	value,
	tone = "neutral",
}: {
	icon: typeof ShieldCheck;
	label: string;
	value: string;
	tone?: "success" | "warning" | "critical" | "info" | "neutral";
}) {
	const dotTone =
		tone === "success"
			? "bg-teal"
			: tone === "warning"
			? "bg-orange"
			: tone === "critical"
			? "bg-coral"
			: tone === "info"
			? "bg-sky"
			: "bg-sand/40";

	return (
		<div className="flex items-center justify-between gap-3 rounded-lg bg-sand/5 px-3 py-2.5 ring-1 ring-sand/15">
			<div className="flex min-w-0 items-center gap-2">
				<Icon className="size-3.5 shrink-0 text-orange" />
				<span className="truncate font-mono text-[10px] uppercase tracking-[0.14em] text-sand/70">
					{label}
				</span>
			</div>
			<div className="flex min-w-0 items-center gap-2">
				<span className="truncate text-[12px] font-medium text-sand">
					{value}
				</span>
				<span className={cn("size-1.5 shrink-0 rounded-full", dotTone)} />
			</div>
		</div>
	);
}
