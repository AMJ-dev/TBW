import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Calculator, Percent, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { AppShell, Metric, WorkspacePageHeader } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

type FinancialConfiguration = {
	base_currency: string;
	vat_rate: number;
	fob_levy_rate: number;
	port_development_surcharge_rate: number;
	etls_levy_rate: number;
};
const rules: { key: keyof Omit<FinancialConfiguration, "base_currency">; name: string; authority: string; description: string }[] = [
	{ key: "vat_rate", name: "Value Added Tax", authority: "VAT", description: "Configured value added tax rate for applicable charges." },
	{ key: "fob_levy_rate", name: "FOB Levy", authority: "FOB", description: "Configured levy rate applied to eligible charge values." },
	{ key: "port_development_surcharge_rate", name: "Port Development Surcharge", authority: "PDS", description: "Configured port development surcharge rate." },
	{ key: "etls_levy_rate", name: "ECOWAS Trade Liberalisation Scheme Levy", authority: "ETLS", description: "Configured ETLS levy rate for eligible transactions." },
];
const numberFormat = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 4 });
const money = (amount: number, currency: string) => new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);

export default function FinanceTaxRoute() {
	const [configuration, setConfiguration] = useState<FinancialConfiguration | null>(null);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [form, setForm] = useState<FinancialConfiguration>({ base_currency: "NGN", vat_rate: 0, fob_levy_rate: 0, port_development_surcharge_rate: 0, etls_levy_rate: 0 });
	const [reason, setReason] = useState("");
	const [baseAmount, setBaseAmount] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/admin/config/financial/");
			const result = response.data as Resp;
			if (result.error || !result.code) throw new Error(typeof result.message === "string" ? result.message : typeof result.data === "string" ? result.data : "Could not load financial configuration.");
			const data = result.code as FinancialConfiguration;
			setConfiguration(data);
			setForm(data);
		} catch (requestError) {
			setConfiguration(null);
			setError(requestError instanceof Error ? requestError.message : "Could not load financial configuration.");
		} finally { setLoading(false); }
	}, []);
	useEffect(() => { void load(); }, [load]);

	const taxEstimate = useMemo(() => {
		const base = Number(baseAmount);
		if (!configuration || !Number.isFinite(base) || base <= 0) return null;
		const lines = rules.map((rule) => ({ name: rule.name, rate: configuration[rule.key], amount: base * configuration[rule.key] / 100 }));
		return { lines, total: lines.reduce((sum, line) => sum + line.amount, 0) };
	}, [baseAmount, configuration]);

	const save = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSaving(true);
		setError("");
		const payload = new FormData();
		payload.set("base_currency", form.base_currency);
		payload.set("vat_rate", String(form.vat_rate));
		payload.set("fob_levy_rate", String(form.fob_levy_rate));
		payload.set("port_development_surcharge_rate", String(form.port_development_surcharge_rate));
		payload.set("etls_levy_rate", String(form.etls_levy_rate));
		payload.set("change_reason", reason.trim());
		try {
			const response = await http.post("/admin/config/financial/update/", payload);
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.data === "string" ? result.data : "Could not save the tax configuration.");
			setConfiguration(result.code as FinancialConfiguration);
			setReason("");
		} catch (requestError) {
			setError(requestError instanceof Error ? requestError.message : "Could not save the tax configuration.");
		} finally { setSaving(false); }
	};

	return (
		<AppShell title="Tax Rules" eyebrow="Finance · Tax & levies">
			<WorkspacePageHeader eyebrow="Finance workspace · Financial configuration" title="Tax and levy rates" detail="Rates shown here are the current saved financial configuration. Updates require a reason and are written to the audit trail." actions={<Button variant="outline" onClick={() => void load()} disabled={loading} className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>} />
			{error && <div role="alert" className="rounded-lg border border-coral/30 bg-coral/5 p-4 text-sm text-coral">{error}</div>}
			<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{rules.map((rule) => <Metric key={rule.key} label={rule.authority} value={loading ? "…" : configuration ? `${numberFormat.format(configuration[rule.key])}%` : "—"} detail={rule.name} tone="info" icon={Percent} />)}</div>
			<div className="grid gap-6 xl:grid-cols-12">
				<section className="rounded-xl bg-paper p-5 ring-1 ring-line xl:col-span-7"><div className="flex items-center gap-2 border-b border-line pb-4"><ShieldCheck className="size-5 text-orange-deep" /><div><h3 className="font-display text-base font-bold text-ink">Saved rate configuration</h3><p className="text-xs text-ink-soft">Currency: {configuration?.base_currency ?? "—"}</p></div></div>{loading ? <p className="py-10 text-center text-sm text-ink-soft">Loading tax configuration…</p> : configuration ? <div className="divide-y divide-line">{rules.map((rule) => <div key={rule.key} className="py-4"><div className="flex items-start justify-between gap-4"><div><p className="text-sm font-semibold text-ink">{rule.name}</p><p className="mt-1 text-xs leading-5 text-ink-soft">{rule.description}</p></div><span className="font-mono text-sm font-bold text-orange-deep">{numberFormat.format(configuration[rule.key])}%</span></div></div>)}</div> : <p className="py-10 text-center text-sm text-ink-soft">Tax rates could not be loaded.</p>}</section>
				<form onSubmit={save} className="space-y-4 rounded-xl bg-paper p-5 ring-1 ring-line xl:col-span-5"><div className="border-b border-line pb-4"><h3 className="font-display text-base font-bold text-ink">Update rates</h3><p className="mt-1 text-xs leading-5 text-ink-soft">Each rate must be from 0% to 100%. The saved configuration is used by finance services.</p></div><label className="block text-xs font-semibold text-ink-soft">Base currency<select value={form.base_currency} onChange={(event) => setForm((current) => ({ ...current, base_currency: event.target.value }))} className="mt-1.5 h-10 w-full rounded-md border border-line bg-sand px-3 text-sm text-ink"><option>NGN</option><option>USD</option><option>GBP</option><option>EUR</option></select></label><div className="grid gap-3 sm:grid-cols-2">{rules.map((rule) => <label key={rule.key} className="block text-xs font-semibold text-ink-soft">{rule.authority} rate (%)<Input required min="0" max="100" step="0.0001" type="number" value={form[rule.key]} onChange={(event) => setForm((current) => ({ ...current, [rule.key]: Number(event.target.value) }))} className="mt-1.5 border-line bg-sand" /></label>)}</div><label className="block text-xs font-semibold text-ink-soft">Change reason<textarea required minLength={1} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1.5 min-h-20 w-full rounded-md border border-line bg-sand px-3 py-2 text-sm text-ink" placeholder="Explain why the rates are changing." /></label><Button type="submit" disabled={saving || loading || !reason.trim()} className="w-full bg-orange text-white hover:bg-orange-deep"><Save className="size-4" /> {saving ? "Saving…" : "Save financial configuration"}</Button></form>
			</div>
			<section className="rounded-xl bg-paper p-5 ring-1 ring-line"><div className="flex items-center gap-2"><Calculator className="size-5 text-orange-deep" /><div><h3 className="font-display text-base font-bold text-ink">Estimate configured charges</h3><p className="text-xs text-ink-soft">Illustrative calculation against a base amount; applicability still depends on the transaction rules.</p></div></div><div className="mt-4 grid gap-5 lg:grid-cols-12"><label className="block text-xs font-semibold text-ink-soft lg:col-span-4">Base amount ({configuration?.base_currency ?? "NGN"})<Input min="0" step="0.01" type="number" value={baseAmount} onChange={(event) => setBaseAmount(event.target.value)} placeholder="Enter a charge amount" className="mt-1.5 border-line bg-sand" /></label>{taxEstimate && <div className="grid gap-2 sm:grid-cols-2 lg:col-span-8">{taxEstimate.lines.map((line) => <div key={line.name} className="flex justify-between rounded-md bg-sand/50 p-3 text-xs"><span className="text-ink-soft">{line.name} · {numberFormat.format(line.rate)}%</span><span className="font-mono font-semibold text-ink">{money(line.amount, configuration?.base_currency ?? "NGN")}</span></div>)}<div className="flex justify-between rounded-md bg-ink p-3 text-xs text-paper sm:col-span-2"><span>Estimated total configured charges</span><span className="font-mono font-bold">{money(taxEstimate.total, configuration?.base_currency ?? "NGN")}</span></div></div>}</div></section>
		</AppShell>
	);
}
