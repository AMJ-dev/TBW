import { useState, type FormEvent } from "react";
import { Link } from "@/components/router-link";
import { ArrowRight, Clock3, Mail, MapPin, MessageSquare, Phone, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PublicFrame, PublicKicker } from "@/components/public-shell";
import { http, type Resp } from "@/lib/httpClient";

export default function ContactPage() {
	const [submitting, setSubmitting] = useState(false);
	const [reference, setReference] = useState("");
	const [error, setError] = useState("");

	const submit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const form = event.currentTarget;
		setSubmitting(true);
		setError("");
		try {
			const result = await http.post("/public/enquiry/", new FormData(form));
			const payload = result.data as Resp;
			if (payload.error) throw new Error(typeof payload.data === "string" ? payload.data : "Your enquiry could not be saved.");
			const code = payload.code as { reference?: string } | null;
			setReference(code?.reference || "Submitted");
			form.reset();
			toast.success("Your enquiry has been received.");
		} catch (reason) {
			const message = reason instanceof Error ? reason.message : "Your enquiry could not be saved. Try again.";
			setError(message);
			toast.error(message);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<PublicFrame>
			<main className="border-b border-line bg-paper">
				<div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 lg:grid-cols-[.9fr_1.1fr] lg:px-8 lg:py-20">
					<div>
						<PublicKicker>Contact TRÏNŪ</PublicKicker>
						<h1 className="mt-3 max-w-lg font-display text-4xl font-bold leading-[1.05] text-ink sm:text-5xl">Start with the <span className="text-orange">cargo requirement.</span></h1>
						<p className="mt-5 max-w-lg leading-7 text-ink-soft">Use this form for terminal, cargo tracking, documentation, gate coordination, and service questions. The team will review your enquiry and follow up using the contact details you provide.</p>
						<div className="mt-10 grid gap-3">
							<ContactCard icon={MapPin} label="Facility" value="Abuja, Nigeria" detail="Flagship facility" />
							<ContactCard icon={Mail} label="Enquiry desk" value="TRÏNŪ operations" detail="Follow-up by email" />
							<ContactCard icon={Phone} label="Phone" value="Your preferred callback number" detail="Provide a number in the form" />
							<ContactCard icon={Clock3} label="Coordination" value="24/7 gate operations" detail="Gate and yard movements" />
						</div>
						<div className="mt-8 rounded-2xl bg-slate p-6 text-sand ring-1 ring-slate">
							<div className="flex items-center gap-2"><MessageSquare className="size-4 text-orange" /><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange">Planning a shipment?</p></div>
							<p className="mt-3 font-display text-xl font-bold">Request a service quotation.</p>
							<p className="mt-2 text-sm leading-6 text-sand/75">Share cargo, timing, and service needs to request terminal pricing.</p>
							<Link to="/quote"><Button className="mt-5 bg-orange text-white hover:bg-orange-deep">Request a quote <ArrowRight /></Button></Link>
						</div>
					</div>

					<section className="overflow-hidden rounded-2xl bg-paper shadow-xl ring-1 ring-line" aria-labelledby="contact-form-title">
						<div className="border-b border-line bg-sand p-5 sm:p-6"><p className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange">{reference ? "Enquiry received" : "Send an enquiry"}</p><h2 id="contact-form-title" className="mt-2 font-display text-xl font-bold text-ink">{reference ? "Your enquiry is in our queue." : "Tell us what you need."}</h2></div>
						{reference ? <div className="grid min-h-[400px] place-items-center p-8 text-center">
							<div><div className="mx-auto grid size-14 place-items-center rounded-full bg-teal text-white"><ShieldCheck /></div><h3 className="mt-5 font-display text-2xl font-bold text-ink">Enquiry saved.</h3><p className="mt-2 text-sm text-ink-soft">Reference <span className="font-mono text-ink">{reference}</span></p><p className="mx-auto mt-3 max-w-sm text-[12px] leading-5 text-ink-soft">Your details have been saved for the TRÏNŪ team to review. Keep the reference for follow-up.</p><Button variant="outline" className="mt-6 border-line" onClick={() => { setReference(""); setError(""); }}>Send another enquiry</Button></div>
						</div> : <form onSubmit={submit} className="grid gap-5 p-5 sm:p-6">
							<div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
							<div className="grid gap-4 sm:grid-cols-2"><Field name="contact_name" label="Name" placeholder="Your full name" required /><Field name="company_name" label="Company" placeholder="Company name" /></div>
							<div className="grid gap-4 sm:grid-cols-2"><Field name="email" label="Email" placeholder="name@company.ng" type="email" required /><Field name="phone" label="Phone" placeholder="+234 ..." required /></div>
							<label><span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">Enquiry type</span><select name="enquiry_type" required className="mt-2 h-11 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option value="General terminal enquiry">General terminal enquiry</option><option value="Cargo tracking support">Cargo tracking support</option><option value="Documentation support">Documentation support</option><option value="Gate coordination">Gate coordination</option><option value="Service quotation">Service quotation</option><option value="Other">Other</option></select></label>
							<label><span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">Message</span><textarea name="message" required maxLength={10000} className="mt-2 min-h-36 w-full rounded-md border border-line bg-sand px-3 py-2 text-sm text-ink outline-none placeholder:text-ink-soft/70 focus:ring-2 focus:ring-orange/30" placeholder="Tell us what you need help with" /></label>
							<div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5"><p className="max-w-xs text-[11px] text-ink-soft">Your contact details are used to respond to this enquiry.</p><Button type="submit" disabled={submitting} className="bg-orange text-white hover:bg-orange-deep">{submitting ? "Sending…" : "Send enquiry"} <ArrowRight /></Button></div>
							{error && <p role="alert" className="rounded-md bg-coral/10 p-3 text-sm text-coral">{error}</p>}
						</form>}
					</section>
				</div>
			</main>
		</PublicFrame>
	);
}

function Field({ name, label, placeholder, type = "text", required = false }: { name: string; label: string; placeholder: string; type?: string; required?: boolean }) {
	return <label><span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">{label}</span><Input name={name} required={required} type={type} placeholder={placeholder} className="mt-2 h-11 border-line bg-sand text-ink" /></label>;
}
function ContactCard({ icon: Icon, label, value, detail }: { icon: typeof MapPin; label: string; value: string; detail: string }) {
	return <div className="flex items-start gap-4 rounded-xl bg-sand p-4 ring-1 ring-line"><div className="grid size-10 shrink-0 place-items-center rounded-md bg-orange text-white"><Icon className="size-5" /></div><div className="min-w-0 flex-1"><p className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">{label}</p><p className="mt-1 text-sm font-semibold text-ink">{value}</p><p className="mt-0.5 text-[12px] text-ink-soft">{detail}</p></div></div>;
}
