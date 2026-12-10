import { useEffect, useState } from "react";
import { Link } from "@/components/router-link";
import {
	AlertTriangle,
	ArrowLeft,
	Percent,
	Save,
	ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, StatusBadge } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";

interface FinancialConfig {
	baseCurrency: string;
	vatRate: number;
	fobLevyRate: number;
	portDevelopmentSurchargeRate: number;
	etlsLevyRate: number;
	chargeRules: TerminalChargeRule[];
}

interface TerminalChargeRule {
	charge_key: string;
	charge_name: string;
	category: string;
	unit_basis: "PER_CONTAINER" | "PER_BILL_OF_LADING";
	container_size: string;
	amount: number;
	currency: string;
	is_active: boolean;
}

const emptyConfig: FinancialConfig = {
	baseCurrency: "NGN",
	vatRate: 7.5,
	fobLevyRate: 0,
	portDevelopmentSurchargeRate: 0,
	etlsLevyRate: 0,
	chargeRules: [],
};

export default function AdminFinancialConfigurationPage() {
	const [config, setConfig] = useState<FinancialConfig>(emptyConfig);
	const [savedConfig, setSavedConfig] = useState<FinancialConfig>(emptyConfig);
	const [changeReason, setChangeReason] = useState("");
	const [dirty, setDirty] = useState(false);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");

	const fetchAll = async () => {
		setLoading(true);
		setError("");
		try {
			const res = await http.get("/admin/config/financial/");
			const resp: Resp = res.data;
			if (resp.error) {
				setError(resp.data || "Could not load financial configuration.");
				return;
			}
			const payload: any = resp.code ?? {};

			const loaded: FinancialConfig = {
				baseCurrency:
					payload.base_currency ?? payload.baseCurrency ?? "NGN",
				vatRate: Number(payload.vat_rate ?? payload.vatRate ?? 7.5),
				fobLevyRate: Number(
					payload.fob_levy_rate ?? payload.fobLevyRate ?? 0
				),
				portDevelopmentSurchargeRate: Number(
					payload.port_development_surcharge_rate ??
						payload.portDevelopmentSurchargeRate ??
						0
				),
				etlsLevyRate: Number(
					payload.etls_levy_rate ?? payload.etlsLevyRate ?? 0
				),
				chargeRules: Array.isArray(payload.charge_rules)
					? payload.charge_rules.map((rule: TerminalChargeRule) => ({
							...rule,
							amount: Number(rule.amount),
						}))
					: [],
			};

			setConfig(loaded);
			setSavedConfig(loaded);
			setChangeReason("");
			setDirty(false);
		} catch (err: any) {
			setError(
				err?.response?.data?.message ||
					"Could not load financial configuration."
			);
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		void fetchAll();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const update = <K extends keyof FinancialConfig>(
		key: K,
		value: FinancialConfig[K]
	) => {
		setConfig((previous) => {
			const next = { ...previous, [key]: value };
			setDirty(JSON.stringify(next) !== JSON.stringify(savedConfig));
			return next;
		});
	};

	const updateCharge = (chargeKey: string, containerSize: string, amount: number) => {
		setConfig((previous) => {
			const next = {
				...previous,
				chargeRules: previous.chargeRules.map((rule) =>
					rule.charge_key === chargeKey && rule.container_size === containerSize
						? { ...rule, amount }
						: rule
				),
			};
			setDirty(JSON.stringify(next) !== JSON.stringify(savedConfig));
			return next;
		});
	};

	const validate = () => {
		const rates = [
			["VAT", config.vatRate],
			["FOB Levy", config.fobLevyRate],
			["Port Development Surcharge", config.portDevelopmentSurchargeRate],
			["ETLS Levy", config.etlsLevyRate],
		] as const;

		for (const [label, value] of rates) {
			if (!Number.isFinite(value) || value < 0 || value > 100) {
				toast.error(`${label} rate must be between 0 and 100.`);
				return false;
			}
		}

		if (config.chargeRules.length && config.chargeRules.some((rule) => !Number.isFinite(rule.amount) || rule.amount <= 0)) {
			toast.error("Every terminal invoice charge needs a positive rate.");
			return false;
		}

		if (!changeReason.trim()) {
			toast.error("Enter a reason for the configuration change.");
			return false;
		}

		if (changeReason.trim().length > 500) {
			toast.error("Change reason cannot exceed 500 characters.");
			return false;
		}

		return true;
	};

	const handleSave = async () => {
		if (!dirty || saving) return;
		if (!validate()) return;

		setSaving(true);
		try {
			const payload = {
				base_currency: config.baseCurrency,
				vat_rate: config.vatRate,
				fob_levy_rate: config.fobLevyRate,
				port_development_surcharge_rate:
					config.portDevelopmentSurchargeRate,
				etls_levy_rate: config.etlsLevyRate,
				...(config.chargeRules.length ? {
					charge_rules: JSON.stringify(config.chargeRules.map(({ charge_key, container_size, amount }) => ({ charge_key, container_size, amount }))),
				} : {}),
				change_reason: changeReason.trim(),
			};

			const res = await http.post(
				"/admin/config/financial/update/",
				payload
			);
			const resp: Resp = res.data;
			if (resp.error) {
				toast.error(
					resp.data || "Could not save the financial configuration."
				);
				return;
			}
			toast.success("Financial configuration saved. Change logged.");
			await fetchAll();
		} catch (err: any) {
			toast.error(
				err?.response?.data?.message ||
					"Could not save the financial configuration."
			);
		} finally {
			setSaving(false);
		}
	};

	const handleDiscard = async () => {
		await fetchAll();
		toast.message("Changes discarded.");
	};

	if (loading) {
		return (
			<AppShell
				title="Financial Rules"
				eyebrow="Administration · Configuration"
			>
				<div className="flex items-center justify-center rounded-2xl bg-paper p-10 ring-1 ring-line">
					<span className="size-6 animate-spin rounded-full border-2 border-orange/25 border-t-orange" />
				</div>
			</AppShell>
		);
	}

	if (error) {
		return (
			<AppShell
				title="Financial Rules"
				eyebrow="Administration · Configuration"
			>
				<div className="rounded-2xl bg-paper p-6 ring-1 ring-line sm:p-8">
					<div className="flex items-start gap-3">
						<div className="grid size-10 shrink-0 place-items-center rounded-md bg-carmine text-white">
							<AlertTriangle className="size-5" />
						</div>
						<div>
							<p className="font-display text-base font-bold text-ink">
								Could not load financial configuration
							</p>
							<p className="mt-1 text-sm leading-6 text-ink-soft">{error}</p>
						</div>
					</div>
					<div className="mt-5">
						<Button
							onClick={() => void fetchAll()}
							className="bg-orange text-white hover:bg-orange-deep"
						>
							Try again
						</Button>
					</div>
				</div>
			</AppShell>
		);
	}

	return (
		<AppShell
			title="Financial Rules"
			eyebrow="Administration · Configuration"
		>
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div className="min-w-0">
					<Link
						to="/admin/configuration"
						className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft hover:text-orange"
					>
						<ArrowLeft className="size-3.5" />
						Back to configuration
					</Link>

					<h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
						Financial Rules
					</h2>

					<p className="mt-2 max-w-2xl text-sm leading-6 text-ink-soft">
						Configure tax estimates and the terminal charges used when an
						operator issues a shipment invoice. Every change is logged.
					</p>
				</div>

				{dirty && <StatusBadge label="Unsaved changes" tone="warning" />}
			</div>

			<section className="mt-6 rounded-2xl bg-paper p-5 ring-1 ring-line">
				<div className="flex items-start gap-3">
					<div className="grid size-10 shrink-0 place-items-center rounded-lg bg-orange/10 text-orange-deep">
						<ShieldCheck className="size-5" />
					</div>
					<div>
						<h3 className="text-sm font-semibold text-ink">
							Import charge configuration
						</h3>
						<p className="mt-1 text-xs leading-5 text-ink-soft">
							Maintain the percentage rates used when preparing estimated
							customs charges. Confirm each rate and its calculation basis
							against current government guidance before applying it.
						</p>
					</div>
				</div>
			</section>

			<section className="mt-5 rounded-2xl bg-paper ring-1 ring-line">
				<SectionHeader
					title="Import charges"
					description="Set the percentage rates for each charge included in the customs duty estimate."
				/>

				<div className="grid gap-5 p-5 sm:grid-cols-2">
					<NumberField
						label="FOB Levy"
						icon={Percent}
						unit="%"
						value={config.fobLevyRate}
						onChange={(value) => update("fobLevyRate", value)}
					/>

					<NumberField
						label="Port Development Surcharge"
						icon={Percent}
						unit="%"
						value={config.portDevelopmentSurchargeRate}
						onChange={(value) =>
							update("portDevelopmentSurchargeRate", value)
						}
					/>

					<NumberField
						label="ETLS Levy"
						icon={Percent}
						unit="%"
						value={config.etlsLevyRate}
						onChange={(value) => update("etlsLevyRate", value)}
					/>

					<NumberField
						label="VAT"
						icon={Percent}
						unit="%"
						value={config.vatRate}
						onChange={(value) => update("vatRate", value)}
					/>
				</div>
			</section>

			<section className="mt-5 rounded-2xl bg-paper ring-1 ring-line">
				<SectionHeader
					title="Terminal invoice charges"
					description="Edit the tariff used for new invoices. Container charges use the selected container size; documentation charges are billed once against the shipment bill of lading. Existing invoices keep their issued rates."
				/>
				<div className="overflow-x-auto">
					<table className="w-full min-w-[760px] text-left text-sm">
						<thead>
							<tr className="border-b border-line bg-sand/40 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
								<th className="px-5 py-3 font-medium">Service</th>
								<th className="px-5 py-3 font-medium">Category</th>
								<th className="px-5 py-3 font-medium">Billed by</th>
								<th className="px-5 py-3 font-medium">Container size</th>
								<th className="px-5 py-3 font-medium">Rate</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-line">
							{config.chargeRules.map((rule) => (
								<tr key={`${rule.charge_key}-${rule.container_size}`}>
									<td className="px-5 py-3 font-medium text-ink">{rule.charge_name}</td>
									<td className="px-5 py-3 text-xs text-ink-soft">{rule.category}</td>
									<td className="px-5 py-3 text-xs text-ink-soft">{rule.unit_basis === "PER_BILL_OF_LADING" ? "Per bill of lading" : "Per container"}</td>
									<td className="px-5 py-3 text-xs text-ink-soft">{rule.container_size === "ALL" ? "All sizes" : rule.container_size.toLowerCase()}</td>
									<td className="px-5 py-3">
										<div className="flex max-w-48 items-center gap-2">
											<span className="font-mono text-xs text-ink-soft">{rule.currency}</span>
											<Input
												aria-label={`${rule.charge_name} ${rule.container_size} rate`}
												required
												min="0.01"
												step="0.01"
												type="number"
												value={rule.amount}
												disabled={!rule.is_active}
												onChange={(event) => updateCharge(rule.charge_key, rule.container_size, Number(event.target.value))}
												className="border-line bg-sand text-ink"
											/>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
					{!config.chargeRules.length && <p className="p-5 text-sm text-ink-soft">Terminal charge rates are not available. Apply the shipment terminal billing migration to load the tariff.</p>}
				</div>
			</section>

			<section className="mt-5 rounded-2xl bg-paper p-5 ring-1 ring-line">
				<label className="block">
					<span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
						<AlertTriangle className="size-3.5 text-orange" />
						Reason for configuration change
					</span>

					<textarea
						value={changeReason}
						onChange={(event) => setChangeReason(event.target.value)}
						maxLength={500}
						rows={3}
						placeholder="Explain why these financial settings are being changed."
						className="mt-2 w-full rounded-md border border-line bg-sand p-3 text-sm text-ink outline-none focus:ring-2 focus:ring-orange/25"
					/>

					<span className="mt-1 block text-right font-mono text-[10px] text-ink-soft">
						{changeReason.length}/500
					</span>
				</label>
			</section>

			<div className="sticky bottom-4 z-10 mt-5 rounded-2xl bg-slate p-4 text-sand ring-1 ring-slate shadow-xl">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div>
						<p className="font-mono text-[10px] uppercase tracking-[0.16em] text-orange">
							{dirty ? "Unsaved changes" : "All changes saved"}
						</p>

						<p className="mt-1 text-xs text-sand/75">
							{dirty
								? "Save to apply the updated financial and terminal charge settings."
								: "No pending changes."}
						</p>
					</div>

					<div className="flex flex-wrap items-center gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={handleDiscard}
							disabled={!dirty || saving}
							className="border-sand/25 bg-transparent text-sand hover:bg-sand/10 disabled:opacity-40"
						>
							Discard
						</Button>

						<Button
							type="button"
							onClick={handleSave}
							disabled={!dirty || saving}
							className="bg-orange text-white hover:bg-orange-deep disabled:opacity-60"
						>
							<Save className="size-4" />
							{saving ? "Saving…" : "Save changes"}
						</Button>
					</div>
				</div>
			</div>
		</AppShell>
	);
}

function SectionHeader({
	title,
	description,
}: {
	title: string;
	description: string;
}) {
	return (
		<div className="border-b border-line p-5">
			<h3 className="font-display text-sm font-bold text-ink">{title}</h3>
			<p className="mt-1 text-xs leading-5 text-ink-soft">{description}</p>
		</div>
	);
}

function NumberField({
	label,
	icon: Icon,
	unit,
	value,
	onChange,
}: {
	label: string;
	icon: typeof Percent;
	unit: string;
	value: number;
	onChange: (value: number) => void;
}) {
	return (
		<label className="block">
			<span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">
				<Icon className="size-3.5 text-orange" />
				{label}
			</span>

			<div className="mt-1.5 flex flex-wrap items-center gap-2">
				<Input
					type="number"
					min={0}
					step="any"
					value={String(value)}
					onChange={(event) =>
						onChange(
							event.target.value === ""
								? 0
								: Number(event.target.value)
						)
					}
					className="h-11 w-44 border-line bg-sand font-mono text-sm text-ink"
				/>

				<span className="font-mono text-[11px] text-ink-soft">{unit}</span>
			</div>
		</label>
	);
}
