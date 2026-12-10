import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "@/components/router-link";
import { AlertTriangle, ArrowRight, BadgeCheck, Fingerprint, QrCode, ShieldCheck } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PublicFrame, PublicKicker, PublicStatus } from "@/components/public-shell";
import { http, type Resp } from "@/lib/httpClient";

type VerifiedPass = {
	reference: string;
	document_type: string;
	issued_at: string;
	issuer: string;
	pass_status: string;
	appointment_status: string;
	appointment_date: string;
	slot_time: string;
	validity_label: string;
	appointment_is_today: boolean;
};

const initialCode = new URLSearchParams(window.location.search).get("code") ?? "";

function formatTimestamp(value: string) {
	if (!value) return "Not recorded";
	return value.replace("T", " ").slice(0, 16);
}

export default function VerifyPage() {
	const [code, setCode] = useState(initialCode);
	const [verified, setVerified] = useState<VerifiedPass | null>(null);
	const [lookupError, setLookupError] = useState("");
	const [notFound, setNotFound] = useState(false);
	const [busy, setBusy] = useState(false);

	const verifyCode = useCallback(async (rawCode: string) => {
		const cleaned = rawCode.trim().toUpperCase();
		setCode(cleaned);
		setVerified(null);
		setLookupError("");
		setNotFound(false);

		if (!cleaned) {
			setLookupError("Enter the reference printed on the TRÏNŪ gate pass.");
			return;
		}

		setBusy(true);
		try {
			const response = await http.get("/public/document-verification/", {
				params: { code: cleaned },
				showLoading: false,
			});
			const result = response.data as Resp;
			if (result.error || !result.code) {
				throw new Error(String(result.message || result.data || "Verification could not be completed."));
			}
			setVerified(result.code as VerifiedPass);
		} catch (requestError) {
			const response = (requestError as { response?: { status?: number; data?: Resp } }).response;
			const responseData = response?.data;
			setNotFound(response?.status === 404);
			setLookupError(
				typeof responseData?.message === "string"
					? responseData.message
					: typeof responseData?.data === "string"
						? responseData.data
						: requestError instanceof Error
							? requestError.message
							: "Verification is temporarily unavailable. Please try again shortly.",
			);
		} finally {
			setBusy(false);
		}
	}, []);

	useEffect(() => {
		if (initialCode) void verifyCode(initialCode);
	}, [verifyCode]);

	useEffect(() => {
		if (verified || lookupError) {
			document.getElementById("verification-result")?.scrollIntoView({ behavior: "smooth", block: "start" });
		}
	}, [verified, lookupError]);

	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		void verifyCode(code);
	};

	const verificationUrl = verified
		? `${window.location.origin}/verify?code=${encodeURIComponent(verified.reference)}`
		: "";
	const statusTone = verified?.validity_label === "Active today"
		? "success"
		: verified?.validity_label === "Upcoming"
			? "info"
			: "warning";

	return (
		<PublicFrame>
			<main>
				<section className="relative overflow-hidden border-b border-line bg-sand">
					<div aria-hidden="true" className="pointer-events-none absolute -right-32 -top-40 size-[560px] rounded-full bg-orange/20 blur-3xl" />
					<div aria-hidden="true" className="pointer-events-none absolute -left-40 bottom-0 size-[420px] rounded-full bg-carmine/15 blur-3xl" />
					<div className="relative mx-auto flex max-w-4xl flex-col items-center px-5 py-16 text-center lg:px-8 lg:py-20">
						<span className="inline-flex items-center gap-1.5 rounded-full bg-paper px-3 py-1 font-mono text-[12px] uppercase tracking-[0.16em] text-orange ring-1 ring-orange/25">
							<ShieldCheck className="size-3.5" /> TRÏNŪ record verification
						</span>
						<h1 className="mt-5 max-w-2xl font-display text-4xl font-bold leading-[1.05] text-ink sm:text-5xl lg:text-6xl">
							Verify a <span className="text-orange">gate pass.</span>
						</h1>
						<p className="mt-5 max-w-2xl text-base leading-7 text-ink-soft sm:text-lg">
							Check a gate-pass reference against the current TRÏNŪ terminal record. The result shows the pass type, issue time, appointment, and current pass status.
						</p>

						<div className="mt-10 w-full max-w-2xl rounded-2xl bg-paper p-6 text-left shadow-xl ring-1 ring-line sm:p-7">
							<form onSubmit={submit} className="flex flex-col gap-4">
								<label htmlFor="docCode" className="font-mono text-[12px] uppercase tracking-[0.14em] text-ink-soft">Gate-pass reference</label>
								<div className="relative">
									<Input
										id="docCode"
										value={code}
										onChange={(event) => {
											setCode(event.target.value);
											setVerified(null);
											setLookupError("");
											setNotFound(false);
										}}
										className="h-12 border-line bg-sand pr-12 font-mono text-ink"
										placeholder="TRN-GP-2026-XXXXXXXXXXXX"
										autoComplete="off"
										aria-describedby="verification-help"
									/>
									<Fingerprint className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
								</div>
								<p id="verification-help" className="text-[12px] leading-5 text-ink-soft">Enter the pass code printed on the gate slip or scan its QR code.</p>
								<Button type="submit" disabled={busy} className="mt-1 h-12 w-full bg-orange text-white hover:bg-orange-deep">
									{busy ? "Checking terminal record…" : <>Verify pass <ArrowRight /></>}
								</Button>
							</form>
						</div>
					</div>
				</section>

				{verified && (
					<section id="verification-result" className="scroll-mt-24 bg-paper">
						<div className="mx-auto max-w-4xl px-5 py-12 lg:px-8 lg:py-16">
							<div className="overflow-hidden rounded-2xl bg-paper shadow-lg ring-1 ring-line">
								<div className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-sand p-6 sm:p-7">
									<div className="flex items-start gap-3">
										<div className="grid size-12 shrink-0 place-items-center rounded-xl bg-orange text-white"><BadgeCheck className="size-6" /></div>
										<div>
											<div className="flex flex-wrap items-center gap-2">
												<PublicStatus label="Terminal record matched" tone="success" />
												<PublicStatus label={verified.validity_label} tone={statusTone} />
											</div>
											<h2 className="mt-2 font-display text-xl font-bold text-ink sm:text-2xl">{verified.document_type}</h2>
										</div>
									</div>
									<Button variant="outline" onClick={() => window.print()} className="border-line bg-paper text-ink hover:bg-sand print:hidden">Print result</Button>
								</div>

								<div className="grid gap-6 p-6 sm:p-7 lg:grid-cols-[1fr_190px]">
									<dl className="grid content-start gap-5 text-sm sm:grid-cols-2">
										<div><dt className="font-mono text-[12px] uppercase tracking-[0.13em] text-ink-soft">Pass reference</dt><dd className="mt-1 break-all font-mono font-semibold text-ink">{verified.reference}</dd></div>
										<div><dt className="font-mono text-[12px] uppercase tracking-[0.13em] text-ink-soft">Issued</dt><dd className="mt-1 font-mono text-ink">{formatTimestamp(verified.issued_at)}</dd></div>
										<div><dt className="font-mono text-[12px] uppercase tracking-[0.13em] text-ink-soft">Issuing authority</dt><dd className="mt-1 text-ink">{verified.issuer}</dd></div>
										<div><dt className="font-mono text-[12px] uppercase tracking-[0.13em] text-ink-soft">Pass status</dt><dd className="mt-1 text-ink">{verified.pass_status}</dd></div>
										<div><dt className="font-mono text-[12px] uppercase tracking-[0.13em] text-ink-soft">Appointment</dt><dd className="mt-1 font-mono text-ink">{verified.appointment_date || "Not recorded"}</dd></div>
										<div><dt className="font-mono text-[12px] uppercase tracking-[0.13em] text-ink-soft">Time slot</dt><dd className="mt-1 text-ink">{verified.slot_time || "Not recorded"}</dd></div>
										<div className="sm:col-span-2"><dt className="font-mono text-[12px] uppercase tracking-[0.13em] text-ink-soft">Appointment status</dt><dd className="mt-1 text-ink">{verified.appointment_status}</dd></div>
									</dl>
									<div className="flex flex-col items-center justify-center gap-3 rounded-xl bg-sand p-4 ring-1 ring-line print:hidden">
										<QRCodeSVG value={verificationUrl} size={148} level="M" bgColor="#F7F3EA" fgColor="#17211F" title="Scan to verify this TRÏNŪ gate pass" />
										<p className="text-center font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">Scan to verify this pass</p>
									</div>
								</div>

								<div className="border-t border-line bg-sand px-6 py-4 sm:px-7">
									<div className="flex items-start gap-3">
										<ShieldCheck className="mt-0.5 size-5 shrink-0 text-orange" />
										<p className="text-[13px] leading-6 text-ink-soft">
											A record match confirms that this gate-pass reference exists in the TRÏNŪ terminal system. It does not grant entry or cargo release. Gate staff must complete the applicable appointment, driver, vehicle, cargo, and release checks.
										</p>
									</div>
								</div>
							</div>
						</div>
					</section>
				)}

				{lookupError && (
					<section id="verification-result" className="scroll-mt-24 bg-paper">
						<div className="mx-auto max-w-4xl px-5 py-12 lg:px-8 lg:py-16">
							<div className={`rounded-2xl border-l-4 p-6 ring-1 sm:p-7 ${notFound ? "border-carmine bg-carmine/5 ring-carmine/25" : "border-orange bg-orange/5 ring-orange/25"}`}>
								<div className="flex items-start gap-3">
									<div className={`grid size-10 shrink-0 place-items-center rounded-md text-white ${notFound ? "bg-carmine" : "bg-orange"}`}><AlertTriangle className="size-5" /></div>
									<div>
										<p className="font-display text-base font-bold text-ink">{notFound ? "No matching gate pass" : "Verification unavailable"}</p>
										<p className="mt-1 text-sm leading-6 text-ink-soft">{lookupError}</p>
										{notFound && <p className="mt-2 text-[12px] leading-5 text-ink-soft">Do not rely on an unmatched pass. Confirm it with terminal staff before proceeding.</p>}
										<Link to="/contact" className="mt-3 inline-flex items-center gap-1 font-mono text-[12px] font-semibold uppercase tracking-[0.12em] text-orange hover:text-orange-deep">Contact the terminal <ArrowRight className="size-3.5" /></Link>
									</div>
								</div>
							</div>
						</div>
					</section>
				)}

				<section className="bg-sand">
					<div className="mx-auto grid max-w-5xl gap-6 px-5 py-12 sm:grid-cols-2 lg:px-8">
						<div className="rounded-2xl bg-paper p-6 ring-1 ring-line sm:p-7">
							<PublicKicker>What this checks</PublicKicker>
							<h2 className="mt-2 font-display text-lg font-bold text-ink">A live gate-pass record</h2>
							<p className="mt-3 text-sm leading-6 text-ink-soft">The code is matched against the gate-pass record. The result reports its current status and appointment window without revealing driver, vehicle, organisation, or cargo details.</p>
						</div>
						<div className="rounded-2xl bg-paper p-6 ring-1 ring-line sm:p-7">
							<PublicKicker>Need another service?</PublicKicker>
							<h2 className="mt-2 font-display text-lg font-bold text-ink">Track cargo movement</h2>
							<p className="mt-3 text-sm leading-6 text-ink-soft">Use your container, bill of lading, or terminal reference to see the public shipment timeline.</p>
							<Link to="/tracking" className="mt-4 inline-flex"><Button variant="outline" className="border-line bg-paper text-ink hover:bg-sand">Open cargo tracking <QrCode className="size-4" /></Button></Link>
						</div>
					</div>
				</section>
			</main>
		</PublicFrame>
	);
}
