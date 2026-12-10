import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calculator,
  CheckCircle2,
  Plus,
  Search,
  Trash2,
  Wallet,
  Mail,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";
import { PublicFrame, PublicKicker } from "@/components/public-shell";
import { format_currency } from "@/lib/functions";

type Currency = "NGN" | "USD";

type TariffOption = {
  id: string;
  hs_code: string;
  description: string;
};

type DutyItem = {
  id: string;
  customs_tariff_id: string;
  hs_code: string;
  tariff_description: string;
  quantity: string;
  unit_value: string;
};

type EstimateCharge = {
  rate?: number | string;
  basis?: string;
  amount?: number | string;
};

type EstimateResult = {
  reference?: string;
  currency?: string;
  total_declared_value?: number | string;
  total_customs_duty?: number | string;
  estimated_duty?: number | string;
  total_duty?: number | string;
  total_additional_charges?: number | string;
  total_estimated_charges?: number | string;
  total_charges?: number | string;
  charges?: {
    fob_levy?: EstimateCharge;
    port_development_levy?: EstimateCharge;
    etls_levy?: EstimateCharge;
    vat?: EstimateCharge;
    total_additional_charges?: number | string;
  };
  message?: string;
  email_sent?: boolean;
  email_message?: string | null;
  items?: Array<{
    hs_code?: string;
    description?: string;
    duty_rate?: number | string;
    customs_value?: number | string;
    customs_duty?: number | string;
    duty_amount?: number | string;
    fob_levy_rate?: number | string;
    fob_levy?: number | string;
    port_development_levy_rate?: number | string;
    port_development_levy?: number | string;
    etls_levy_rate?: number | string;
    etls_levy?: number | string;
    vat_rate?: number | string;
    vat_base?: number | string;
    vat?: number | string;
    total_estimated_charges?: number | string;
  }>;
};

const makeId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const createItem = (): DutyItem => ({
  id: makeId(),
  customs_tariff_id: "",
  hs_code: "",
  tariff_description: "",
  quantity: "1",
  unit_value: "",
});

function getEstimateAmount(result: EstimateResult | null) {
  if (!result) return null;

  const amount =
    result.total_estimated_charges ??
    result.total_charges ??
    result.total_customs_duty ??
    result.estimated_duty ??
    result.total_duty;
    
  if (amount === undefined || amount === null || amount === "") return null;

  const parsed = Number(amount);
  return Number.isFinite(parsed) ? parsed : null;
}

function getChargeAmount(charge?: EstimateCharge) {
  if (charge?.amount === undefined || charge.amount === null || charge.amount === "") {
    return null;
  }

  const amount = Number(charge.amount);
  return Number.isFinite(amount) ? amount : null;
}

export default function CustomsDutyCalculatorPage() {
  const [items, setItems] = useState<DutyItem[]>([createItem()]);
  const [currency, setCurrency] = useState<Currency>("USD");
  const [sendEmail, setSendEmail] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [calculating, setCalculating] = useState(false);
  const [estimate, setEstimate] = useState<EstimateResult | null>(null);
  const [estimateError, setEstimateError] = useState("");

  const updateItem = (
    itemId: string,
    field: keyof Omit<DutyItem, "id">,
    value: string,
  ) => {
    setItems((current) =>
      current.map((item) =>
        item.id === itemId ? { ...item, [field]: value } : item,
      ),
    );
    setEstimate(null);
    setEstimateError("");
  };

  const addItem = () => {
    setItems((current) => [...current, createItem()]);
    setEstimate(null);
    setEstimateError("");
  };

  const removeItem = (itemId: string) => {
    setItems((current) => current.filter((item) => item.id !== itemId));
    setEstimate(null);
    setEstimateError("");
  };

  const totals = useMemo(
    () =>
      items.reduce(
        (result, item) =>
          result + Number(item.quantity || 0) * Number(item.unit_value || 0),
        0,
      ),
    [items],
  );

  const calculateEstimate = async () => {
    if (calculating) return;

    if (!items.length) {
      toast.error("Add at least one item.");
      return;
    }

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index]!;

      if (!item.customs_tariff_id || !item.hs_code) {
        toast.error(`Select an HS code for item ${index + 1}.`);
        return;
      }

      if (!item.quantity || Number(item.quantity) <= 0) {
        toast.error(`Enter a valid quantity for item ${index + 1}.`);
        return;
      }

      if (item.unit_value === "" || Number(item.unit_value) < 0) {
        toast.error(`Enter a valid unit value for item ${index + 1}.`);
        return;
      }
    }

    if (sendEmail) {
      if (!customerName.trim()) {
        toast.error("Enter your name to receive the result by email.");
        return;
      }

      const email = customerEmail.trim();

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        toast.error("Enter a valid email address.");
        return;
      }
    }

    setCalculating(true);
    setEstimate(null);
    setEstimateError("");

    try {
      const formData = new FormData();

      formData.append("currency", currency);
      formData.append("send_email", sendEmail ? "true" : "false");
      formData.append("customer_name", customerName);
      formData.append("customer_email", customerEmail);
      formData.append(
        "items",
        JSON.stringify(
          items.map((item) => ({
            customs_tariff_id: item.customs_tariff_id,
            hs_code: item.hs_code,
            quantity: Number(item.quantity),
            unit_value: Number(item.unit_value),
          })),
        ),
      );

      const response = await http.post("/customs-duty/estimate/", formData);
      const resp = response.data as Resp;

      if (resp.error)
        throw new Error(
          String(resp.data || "Could not calculate the customs duty estimate."),
        );

      const result =
        resp.code && typeof resp.code === "object"
          ? (resp.code as EstimateResult)
          : resp.data && typeof resp.data === "object"
            ? (resp.data as EstimateResult)
            : {};

      setEstimate(result);
      toast.success("Estimated customs duty calculated.");
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Could not calculate the customs duty estimate.";

      setEstimateError(message);
      toast.error(message);
    } finally {
      setCalculating(false);
    }
  };

  const estimatedDuty = getEstimateAmount(estimate);
  const estimateCurrency = estimate?.currency || currency;
  const customsDutyAmount = Number(
    estimate?.total_customs_duty ??
    estimate?.estimated_duty ??
    estimate?.total_duty ??
    0,
  );
  const fobLevyAmount = getChargeAmount(estimate?.charges?.fob_levy);
  const portDevelopmentAmount = getChargeAmount(estimate?.charges?.port_development_levy);
  const etlsLevyAmount = getChargeAmount(estimate?.charges?.etls_levy);
  const vatAmount = getChargeAmount(estimate?.charges?.vat);
  const additionalChargesAmount = Number(
    estimate?.total_additional_charges ??
    estimate?.charges?.total_additional_charges ??
    0,
  );

  return (
    <PublicFrame>
      <main className="min-h-screen bg-sand">
        <section className="relative isolate overflow-hidden border-b border-line bg-paper">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-40 -z-10 size-[520px] rounded-full bg-orange/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-48 -left-28 -z-10 size-[420px] rounded-full bg-carmine/10 blur-3xl"
          />
          <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:py-16 lg:grid-cols-[1fr_300px] lg:items-end lg:px-8">
            <div className="max-w-3xl">
              <PublicKicker>Estimated customs duty calculator</PublicKicker>
              <h1 className="mt-4 font-display text-4xl font-bold leading-[1.08] tracking-tight text-ink sm:text-5xl lg:text-6xl">
                Estimate the customs duty on your imports
                <span className="text-orange"> before you ship.</span>
              </h1>
              <p className="mt-5 max-w-2xl text-sm leading-7 text-ink-soft sm:text-base">
                Search for your goods, enter their quantity and unit value, and
                get an estimated customs duty for your consignment. You can
                estimate costs before you have a container, vessel or shipment
                booking.
              </p>
              <div className="mt-7 flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-line bg-sand px-3.5 py-2 text-xs font-medium text-ink">
                  <Search size={14} className="text-orange" />
                  HS code lookup
                </span>
                <span className="inline-flex items-center gap-2 rounded-full border border-line bg-sand px-3.5 py-2 text-xs font-medium text-ink">
                  <Calculator size={14} className="text-orange" />
                  Multiple goods
                </span>
                <span className="inline-flex items-center gap-2 rounded-full border border-line bg-sand px-3.5 py-2 text-xs font-medium text-ink">
                  <Wallet size={14} className="text-orange" />
                  NGN or USD
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-line bg-sand/80 p-5 sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-soft">
                Quick overview
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-paper p-4">
                  <p className="text-2xl font-bold text-ink">{items.length}</p>
                  <p className="mt-1 text-xs text-ink-soft">
                    {items.length === 1 ? "Item added" : "Items added"}
                  </p>
                </div>
                <div className="rounded-xl bg-paper p-4">
                  <p className="text-2xl font-bold text-orange">{currency}</p>
                  <p className="mt-1 text-xs text-ink-soft">Selected currency</p>
                </div>
              </div>
              <p className="mt-4 text-xs leading-5 text-ink-soft">
                No shipment details required. Start with the goods you want to
                import.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-8 sm:py-10 lg:px-8 lg:py-12">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
            <div className="min-w-0 space-y-6">
              <section className="overflow-hidden rounded-2xl border border-line bg-paper shadow-sm">
                <div className="border-b border-line px-5 py-5 sm:px-6">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-orange/10 text-orange">
                      <Wallet size={19} />
                    </span>
                    <div>
                      <h2 className="font-display text-lg font-bold text-ink">
                        Estimate preferences
                      </h2>
                      <p className="mt-0.5 text-xs text-ink-soft">
                        Choose one currency for every item in this estimate.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="grid gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:p-6">
                  <label className="block min-w-0">
                    <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                      Currency
                    </span>
                    <select
                      value={currency}
                      onChange={(event) => {
                        setCurrency(event.target.value as Currency);
                        setEstimate(null);
                        setEstimateError("");
                      }}
                      className="mt-2 h-12 w-full rounded-xl border border-line bg-sand px-3.5 text-sm font-medium text-ink outline-none transition focus:border-orange focus:ring-2 focus:ring-orange/20"
                    >
                      <option value="USD">USD — US Dollar</option>
                      <option value="NGN">NGN — Nigerian Naira</option>
                    </select>
                  </label>
                  <div className="flex items-start gap-3 rounded-xl bg-sand p-4">
                    <span className="mt-0.5 text-orange">
                      <Info size={17} />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        One currency for all goods
                      </p>
                      <p className="mt-1 text-xs leading-5 text-ink-soft">
                        Every unit value and total will use {currency}. Changing
                        this setting updates all items.
                      </p>
                    </div>
                  </div>
                </div>
              </section>

              <section className="overflow-hidden rounded-2xl border border-line bg-paper shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-5 sm:px-6">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-orange">
                      Step 1
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-ink">
                      Add goods to estimate duty on
                    </h2>
                    <p className="mt-1 text-sm text-ink-soft">
                      Add a separate line for each type of product. Duty is
                      estimated per HS code.
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={addItem}
                    className="h-10 rounded-xl bg-orange px-4 text-white shadow-sm hover:bg-orange-deep"
                  >
                    <Plus className="mr-2 size-4" />
                    Add item
                  </Button>
                </div>

                <div className="space-y-4 p-4 sm:p-6">
                  {items.map((item, index) => (
                    <section
                      key={item.id}
                      className="overflow-visible rounded-xl border border-line bg-paper"
                    >
                      <div className="flex items-center justify-between gap-3 rounded-t-xl bg-sand/70 px-4 py-3.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-orange text-xs font-bold text-white">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-ink">
                              Item {index + 1}
                            </h3>
                            <p className="truncate text-xs text-ink-soft">
                              {item.hs_code
                                ? `${item.hs_code}${item.tariff_description ? ` · ${item.tariff_description}` : ""}`
                                : "Select the HS code for your goods"}
                            </p>
                          </div>
                        </div>
                        {items.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => removeItem(item.id)}
                            className="h-9 shrink-0 rounded-lg px-2.5 text-carmine hover:bg-carmine/10 hover:text-carmine"
                          >
                            <Trash2 className="mr-1.5 size-4" />
                            Remove
                          </Button>
                        )}
                      </div>

                      <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
                        <div className="sm:col-span-2">
                          <TariffSearchField
                            value={item.hs_code}
                            description={item.tariff_description}
                            onSelect={(tariff) => {
                              updateItem(item.id, "hs_code", tariff.hs_code);
                              updateItem(item.id, "customs_tariff_id", tariff.id);
                              updateItem(
                                item.id,
                                "tariff_description",
                                tariff.description,
                              );
                            }}
                            onClear={() => {
                              updateItem(item.id, "hs_code", "");
                              updateItem(item.id, "customs_tariff_id", "");
                              updateItem(item.id, "tariff_description", "");
                            }}
                          />
                        </div>

                        <label className="block min-w-0">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                            Quantity
                          </span>
                          <Input
                            type="number"
                            min="0.0001"
                            step="any"
                            value={item.quantity}
                            onChange={(event) =>
                              updateItem(item.id, "quantity", event.target.value)
                            }
                            placeholder="e.g. 10"
                            className="mt-2 h-12 rounded-xl border-line bg-sand text-ink focus-visible:ring-orange/30"
                          />
                        </label>

                        <label className="block min-w-0">
                          <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                            Unit value ({currency})
                          </span>
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            value={item.unit_value}
                            onChange={(event) =>
                              updateItem(item.id, "unit_value", event.target.value)
                            }
                            placeholder="Enter value per unit"
                            className="mt-2 h-12 rounded-xl border-line bg-sand text-ink focus-visible:ring-orange/30"
                          />
                        </label>

                        <div className="flex items-center justify-between gap-3 rounded-xl border border-orange/20 bg-orange/5 px-4 py-3 sm:col-span-2">
                          <div>
                            <p className="text-xs font-medium text-ink-soft">
                              Declared value for this item
                            </p>
                            <p className="mt-0.5 text-[11px] text-ink-soft">
                              Quantity × unit value
                            </p>
                          </div>
                          <p className="font-mono text-sm font-bold text-ink">
                            {format_currency(
                              Number(item.quantity || 0) *
                                Number(item.unit_value || 0),
                              currency,
                            )}
                          </p>
                        </div>
                      </div>
                    </section>
                  ))}

                  <button
                    type="button"
                    onClick={addItem}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-orange/40 bg-orange/5 px-4 py-4 text-sm font-semibold text-orange-deep transition hover:border-orange hover:bg-orange/10"
                  >
                    <Plus size={16} />
                    Add another item
                  </button>
                </div>
              </section>

              <section className="overflow-hidden rounded-2xl border border-line bg-paper shadow-sm">
                <div className="p-5 sm:p-6">
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-orange/10 text-orange">
                      <Mail size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-display text-lg font-bold text-ink">
                        Receive your estimated duty by email
                      </h2>
                      <p className="mt-1 text-sm leading-6 text-ink-soft">
                        Optional. We can send the estimated customs duty and item
                        breakdown to your inbox.
                      </p>
                    </div>
                    <label className="relative mt-1 inline-flex shrink-0 cursor-pointer items-center">
                      <input
                        type="checkbox"
                        checked={sendEmail}
                        onChange={(event) => setSendEmail(event.target.checked)}
                        className="peer sr-only"
                      />
                      <span className="h-6 w-11 rounded-full bg-line transition peer-checked:bg-orange peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-orange" />
                      <span className="pointer-events-none absolute left-1 top-1 size-4 rounded-full bg-white shadow-sm transition peer-checked:translate-x-5" />
                    </label>
                  </div>

                  {sendEmail && (
                    <div className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
                      <label className="block min-w-0">
                        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                          Your name
                        </span>
                        <Input
                          value={customerName}
                          onChange={(event) => setCustomerName(event.target.value)}
                          placeholder="Enter your name"
                          autoComplete="name"
                          className="mt-2 h-12 rounded-xl border-line bg-sand text-ink"
                        />
                      </label>
                      <label className="block min-w-0">
                        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                          Email address
                        </span>
                        <Input
                          type="email"
                          value={customerEmail}
                          onChange={(event) => setCustomerEmail(event.target.value)}
                          placeholder="you@example.com"
                          autoComplete="email"
                          className="mt-2 h-12 rounded-xl border-line bg-sand text-ink"
                        />
                      </label>
                      <p className="text-xs leading-5 text-ink-soft sm:col-span-2">
                        Your details will only be used to deliver this estimated
                        customs duty.
                      </p>
                    </div>
                  )}
                </div>
              </section>

              <div className="rounded-xl border border-line bg-paper p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <Info size={17} className="mt-0.5 shrink-0 text-orange" />
                  <p className="text-xs leading-5 text-ink-soft">
                    This is an estimate based on the goods and values entered.
                    Final assessments may differ based on customs valuation,
                    exchange rates, exemptions and applicable statutory charges.
                    Other costs may apply as determined by the Federal Government
                    of Nigeria. The Nigeria Customs Service retains sole authority
                    over final duty and valuation.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                onClick={calculateEstimate}
                disabled={calculating}
                className="h-14 w-full rounded-xl bg-orange text-base font-semibold text-white shadow-md shadow-orange/15 transition hover:bg-orange-deep disabled:opacity-60"
              >
                {calculating ? (
                  <>
                    <span className="mr-2 size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    Calculating your estimated duty...
                  </>
                ) : (
                  <>
                    <Calculator className="mr-2 size-5" />
                    Calculate estimated customs duty
                  </>
                )}
              </Button>
            </div>

            <aside className="space-y-5 lg:sticky lg:top-8">
              <section className="overflow-hidden rounded-2xl border border-line bg-paper shadow-sm">
                <div className="border-b border-line px-5 py-5">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-orange/10 text-orange">
                      <Wallet size={19} />
                    </span>
                    <div>
                      <h2 className="font-display font-bold text-ink">
                        Estimated duty summary
                      </h2>
                      <p className="text-xs text-ink-soft">
                        Updates as you add goods
                      </p>
                    </div>
                  </div>
                </div>
                <div className="p-5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-ink-soft">Items added</span>
                    <span className="font-semibold text-ink">{items.length}</span>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3 text-sm">
                    <span className="text-ink-soft">Currency</span>
                    <span className="rounded-full bg-sand px-3 py-1 text-xs font-bold text-ink">
                      {currency}
                    </span>
                  </div>
                  <div className="mt-5 rounded-xl bg-sand p-4">
                    <p className="text-xs font-medium text-ink-soft">
                      Total declared value
                    </p>
                    <p className="mt-2 break-words font-display text-2xl font-bold tracking-tight text-ink">
                      {format_currency(totals, currency)}
                    </p>
                  </div>
                  <p className="mt-4 text-xs leading-5 text-ink-soft">
                    This is the combined value of all goods entered above. The
                    estimated customs duty will appear here after calculation.
                  </p>
                </div>
              </section>

              {estimateError && (
                <section className="rounded-2xl border border-carmine/30 bg-carmine/5 p-5">
                  <p className="text-sm font-semibold text-ink">
                    Estimate unavailable
                  </p>
                  <p className="mt-2 text-xs leading-5 text-ink-soft">
                    {estimateError}
                  </p>
                </section>
              )}

              {estimate && (
                <section className="overflow-hidden rounded-2xl border border-orange/30 bg-paper shadow-sm">
                  <div className="bg-orange/10 px-5 py-4">
                    <div className="flex items-center gap-2 text-orange-deep">
                      <CheckCircle2 size={18} />
                      <p className="text-sm font-bold">
                        Estimated customs duty calculated
                      </p>
                    </div>
                    {estimate.reference && (
                      <p className="mt-2 text-xs text-ink-soft">
                        Reference:{" "}
                        <span className="font-mono font-semibold text-ink">
                          {estimate.reference}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-soft">
                      Total estimated import charges
                    </p>
                    {estimatedDuty !== null ? (
                      <p className="mt-2 break-words font-display text-3xl font-bold tracking-tight text-orange-deep">
                        {format_currency(estimatedDuty, estimateCurrency)}
                      </p>
                    ) : (
                      <p className="mt-2 text-sm leading-6 text-ink-soft">
                        {estimate.message ||
                          "The estimate was returned successfully. See the breakdown below."}
                      </p>
                    )}
                    <div className="mt-4 rounded-xl border border-line bg-sand px-3.5 py-3">
                      <div className="flex items-start gap-2.5">
                        <Info size={15} className="mt-0.5 shrink-0 text-orange" />
                        <p className="text-[11px] leading-5 text-ink-soft">
                          Estimate only. Final customs duty and applicable charges
                          are determined by the Nigeria Customs Service after
                          valuation and examination. Other costs may apply as
                          determined by the Federal Government of Nigeria.
                        </p>
                      </div>
                    </div>
                    <div className="mt-5 space-y-3 border-t border-line pt-4">
                      <div className="flex items-center justify-between gap-3 text-sm">
                        <span className="text-ink-soft">Customs duty</span>
                        <span className="font-semibold text-ink">
                          {format_currency(customsDutyAmount, estimateCurrency)}
                        </span>
                      </div>
                      {fobLevyAmount !== null && (
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="text-ink-soft">
                            FOB Levy{estimate.charges?.fob_levy?.rate !== undefined ? ` (${estimate.charges.fob_levy.rate}%)` : ""}
                          </span>
                          <span className="font-semibold text-ink">
                            {format_currency(fobLevyAmount, estimateCurrency)}
                          </span>
                        </div>
                      )}
                      {portDevelopmentAmount !== null && (
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="text-ink-soft">
                            Port Development Levy{estimate.charges?.port_development_levy?.rate !== undefined ? ` (${estimate.charges.port_development_levy.rate}%)` : ""}
                          </span>
                          <span className="font-semibold text-ink">
                            {format_currency(portDevelopmentAmount, estimateCurrency)}
                          </span>
                        </div>
                      )}
                      {etlsLevyAmount !== null && (
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="text-ink-soft">
                            ETLS Levy{estimate.charges?.etls_levy?.rate !== undefined ? ` (${estimate.charges.etls_levy.rate}%)` : ""}
                          </span>
                          <span className="font-semibold text-ink">
                            {format_currency(etlsLevyAmount, estimateCurrency)}
                          </span>
                        </div>
                      )}
                      {vatAmount !== null && (
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="text-ink-soft">
                            VAT{estimate.charges?.vat?.rate !== undefined ? ` (${estimate.charges.vat.rate}%)` : ""}
                          </span>
                          <span className="font-semibold text-ink">
                            {format_currency(vatAmount, estimateCurrency)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-3 border-t border-line pt-3 text-sm">
                        <span className="text-ink-soft">Total additional charges</span>
                        <span className="font-semibold text-ink">
                          {format_currency(additionalChargesAmount, estimateCurrency)}
                        </span>
                      </div>
                    </div>

                    {estimate.email_message && (
                      <div
                        className={`mt-4 rounded-xl border p-3 text-xs leading-5 ${
                          estimate.email_sent
                            ? "border-orange/30 bg-orange/5 text-ink"
                            : "border-line bg-sand text-ink-soft"
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <Mail size={15} className="mt-0.5 shrink-0 text-orange" />
                          <span>{estimate.email_message}</span>
                        </div>
                      </div>
                    )}

                    {estimate.total_declared_value !== undefined && (
                      <div className="mt-4 flex justify-between gap-3 border-t border-line pt-3 text-sm">
                        <span className="text-ink-soft">Total declared value</span>
                        <span className="font-semibold text-ink">
                          {format_currency(Number(estimate.total_declared_value), estimateCurrency)}
                        </span>
                      </div>
                    )}

                    {estimate.items && estimate.items.length > 0 && (
                      <div className="mt-5 border-t border-line pt-5">
                        <p className="text-xs font-bold uppercase tracking-[0.12em] text-ink-soft">
                          Charges breakdown by item
                        </p>
                        <div className="mt-3 space-y-3">
                          {estimate.items.map((result, index) => (
                            <div
                              key={`${result.hs_code || "item"}-${index}`}
                              className="rounded-xl border border-line bg-sand/70 p-3.5"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="font-mono text-xs font-bold text-orange-deep">
                                    {result.hs_code || `Item ${index + 1}`}
                                  </p>
                                  {result.description && (
                                    <p className="mt-1 text-xs leading-5 text-ink-soft">
                                      {result.description}
                                    </p>
                                  )}
                                </div>
                                {result.duty_rate !== undefined && (
                                  <span className="shrink-0 rounded-full bg-paper px-2.5 py-1 text-[11px] font-semibold text-ink">
                                    {result.duty_rate}%
                                  </span>
                                )}
                              </div>
                              <div className="mt-3 space-y-2 border-t border-line pt-3">
                                {(result.customs_duty ?? result.duty_amount) !== undefined && (
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="text-xs text-ink-soft">Customs duty</span>
                                    <span className="text-xs font-semibold text-ink">
                                      {format_currency(Number(result.customs_duty ?? result.duty_amount), estimateCurrency)}
                                    </span>
                                  </div>
                                )}
                                {result.fob_levy !== undefined && (
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="text-xs text-ink-soft">FOB Levy</span>
                                    <span className="text-xs font-semibold text-ink">
                                      {format_currency(Number(result.fob_levy), estimateCurrency)}
                                    </span>
                                  </div>
                                )}
                                {result.port_development_levy !== undefined && (
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="text-xs text-ink-soft">Port Development Levy</span>
                                    <span className="text-xs font-semibold text-ink">
                                      {format_currency(Number(result.port_development_levy), estimateCurrency)}
                                    </span>
                                  </div>
                                )}
                                {result.etls_levy !== undefined && (
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="text-xs text-ink-soft">ETLS Levy</span>
                                    <span className="text-xs font-semibold text-ink">
                                      {format_currency(Number(result.etls_levy), estimateCurrency)}
                                    </span>
                                  </div>
                                )}
                                {result.vat !== undefined && (
                                  <div className="flex items-center justify-between gap-3">
                                    <span className="text-xs text-ink-soft">VAT</span>
                                    <span className="text-xs font-semibold text-ink">
                                      {format_currency(Number(result.vat), estimateCurrency)}
                                    </span>
                                  </div>
                                )}
                                {result.total_estimated_charges !== undefined && (
                                  <div className="flex items-center justify-between gap-3 border-t border-line pt-2">
                                    <span className="text-xs font-semibold text-ink">Item total</span>
                                    <span className="text-xs font-bold text-ink">
                                      {format_currency(Number(result.total_estimated_charges), estimateCurrency)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}


                  </div>
                </section>
              )}
            </aside>
          </div>
        </section>
      </main>
    </PublicFrame>
  );
}

function TariffSearchField({
  value,
  description,
  onSelect,
  onClear,
}: {
  value: string;
  description: string;
  onSelect: (tariff: TariffOption) => void;
  onClear: () => void;
}) {
  const [query, setQuery] = useState(value);
  const [results, setResults] = useState<TariffOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [searchError, setSearchError] = useState("");

  useEffect(() => {
    setQuery(value);
  }, [value]);

  const searchTariffs = useCallback(async (search: string) => {
    if (search.trim().length < 2) {
      setResults([]);
      setOpen(false);
      return;
    }

    setLoading(true);
    setSearchError("");

    try {
      const response = await http.post(
        "/admin/config/customs-tariffs/search/",
        {
          q: search.trim(),
          as_of: new Date().toISOString().slice(0, 10),
          limit: 20,
          page: 1,
        },
      );

      const resp = response.data as Resp;

      if (resp.error) {
        throw new Error(
          String(resp.data || "Could not search customs tariffs."),
        );
      }

      const result =
        resp.code && typeof resp.code === "object"
          ? (resp.code as Record<string, unknown>)
          : {};

      const tariffs = Array.isArray(result["tariffs"])
        ? result["tariffs"]
        : [];

      setResults(
        tariffs
          .filter((tariff: any) => tariff && tariff.id && tariff.hs_code)
          .map((tariff: any) => ({
            id: String(tariff.id),
            hs_code: String(tariff.hs_code),
            description: String(tariff.description || ""),
          })),
      );
      setOpen(true);
    } catch (error) {
      setSearchError(
        error instanceof Error
          ? error.message
          : "Could not search customs tariffs.",
      );
      setResults([]);
      setOpen(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      if (query.trim().length >= 2 && query !== value) {
        void searchTariffs(query);
      }
    }, 350);

    return () => window.clearTimeout(timeout);
  }, [query, value, searchTariffs]);

  return (
    <div className="relative min-w-0">
      <label className="block">
        <span className="font-mono text-xs uppercase tracking-[0.14em] text-ink-soft">
          Search HS code or goods description
        </span>
        <div className="relative mt-2">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft"
          />
          <Input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
              if (value) onClear();
            }}
            onFocus={() => {
              if (results.length) setOpen(true);
            }}
            placeholder="Search by HS code or product description"
            className="h-11 border-line bg-sand pl-9 text-ink"
          />
        </div>
      </label>

      {value && !open && (
        <p className="mt-1 text-[11px] text-ink-soft">
          Selected: {value}
          {description ? ` · ${description}` : ""}
        </p>
      )}

      {open && (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-line bg-paper shadow-xl">
          {loading ? (
            <p className="p-3 text-xs text-ink-soft">
              Searching customs tariffs...
            </p>
          ) : searchError ? (
            <p className="p-3 text-xs text-carmine">{searchError}</p>
          ) : results.length ? (
            results.map((tariff) => (
              <button
                key={tariff.id}
                type="button"
                onClick={() => {
                  onSelect(tariff);
                  setQuery(tariff.hs_code);
                  setOpen(false);
                }}
                className="block w-full border-b border-line px-3 py-3 text-left last:border-0 hover:bg-sand"
              >
                <span className="block font-mono text-xs font-bold text-orange-deep">
                  {tariff.hs_code}
                </span>
                <span className="mt-1 block text-xs text-ink">
                  {tariff.description || "No tariff description"}
                </span>
              </button>
            ))
          ) : (
            <p className="p-3 text-xs text-ink-soft">
              No matching active tariff found.
            </p>
          )}
        </div>
      )}
    </div>
  );
}