
import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Calculator,
  ChevronRight,
  Home,
  CheckCircle2,
  ClipboardList,
  Container,
  MapPin,
  Package,
  Send,
  Truck,
  Weight,
} from "lucide-react";
import { AppShell } from "@/components/auth-shell";
import { http, type Resp } from "@/lib/httpClient";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type QuoteForm = {
  shipment_type: string;
  cargo_description: string;
  container_size: string;
  container_quantity: string;
  gross_weight: string;
  weight_unit: string;
  origin: string;
  destination: string;
  expected_arrival: string;
  additional_services: string;
};

const initialForm: QuoteForm = {
  shipment_type: "IMPORT",
  cargo_description: "",
  container_size: "",
  container_quantity: "1",
  gross_weight: "",
  weight_unit: "KG",
  origin: "",
  destination: "",
  expected_arrival: "",
  additional_services: "",
};

export default function PortalNewQuotePage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<QuoteForm>(initialForm);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  const updateField = (field: keyof QuoteForm, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError("");
    setSuccess(false);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setSuccess(false);

    if (
      !form.shipment_type ||
      !form.cargo_description.trim() ||
      !form.container_size ||
      !form.container_quantity ||
      !form.gross_weight ||
      !form.origin.trim() ||
      !form.destination.trim()
    ) {
      setError("Please complete all required fields.");
      return;
    }

    if (
      Number(form.container_quantity) < 1 ||
      Number(form.gross_weight) <= 0
    ) {
      setError("Enter a valid container quantity and gross weight.");
      return;
    }

    try {
      setLoading(true);

      const res = await http.post("/portal/quotes/", {
        ...form,
        container_quantity: Number(form.container_quantity),
        gross_weight: Number(form.gross_weight),
      });

      const resp: Resp = res.data;

      if (resp.error) {
        setError(
          typeof resp.data === "string"
            ? resp.data
            : "Unable to submit your quote request."
        );
        return;
      }

      setSuccess(true);
      setForm(initialForm);
    } catch (err: any) {
      setError(
        err?.response?.data?.data ||
          err?.response?.data?.message ||
          "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell title="Request a Quote" eyebrow="PORTAL / QUOTES">
      <div className="mx-auto w-full max-w-5xl space-y-6 pb-10">
        <div className="flex flex-col gap-4">
          <nav className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Link
              to="/portal/dashboard"
              className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
            >
              <Home size={15} />
              Portal
            </Link>
            <ChevronRight size={15} />
            <Link
              to="/portal/quotes"
              className="transition-colors hover:text-foreground"
            >
              Quotes
            </Link>
            <ChevronRight size={15} />
            <span className="font-medium text-foreground">New Quote</span>
          </nav>

          <div>
            <button
              type="button"
              onClick={() => navigate("/portal/quotes")}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <ArrowLeft size={16} />
              Back to Quotes
            </button>
          </div>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-2xl border border-border bg-card p-6 sm:p-8"
        >
          <div className="relative z-10 max-w-2xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-orange/10 text-orange">
              <Calculator size={24} />
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Get a shipment cost estimate
            </h1>

            <p className="mt-2 text-sm leading-6 text-muted-foreground sm:text-base">
              Submit your shipment details and our operations team will
              review your request and prepare a cost estimate.
            </p>
          </div>

          <div className="pointer-events-none absolute -right-10 -top-16 h-64 w-64 rounded-full border-[35px] border-orange/5" />
          <div className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full bg-orange/5 blur-3xl" />
        </motion.div>

        {success && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-start gap-3 rounded-xl border border-orange/30 bg-orange/10 p-4"
          >
            <CheckCircle2 className="mt-0.5 shrink-0 text-orange" size={20} />
            <div>
              <p className="font-semibold text-foreground">
                Quote request submitted
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Your request has been submitted successfully. You can check
                its progress from your quotes page.
              </p>
            </div>
          </motion.div>
        )}

        {error && (
          <div className="rounded-xl border border-carmine/30 bg-carmine/10 p-4 text-sm text-foreground">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <section className="rounded-2xl border border-border bg-card">
            <div className="flex items-center gap-3 border-b border-border p-5 sm:p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange/10 text-orange">
                <ClipboardList size={20} />
              </div>
              <div>
                <h2 className="font-semibold text-foreground">
                  Shipment information
                </h2>
                <p className="text-xs text-muted-foreground">
                  Tell us about the shipment you want to move.
                </p>
              </div>
            </div>

            <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
              <div className="space-y-2">
                <Label>Shipment direction *</Label>
                <Select
                  value={form.shipment_type}
                  onValueChange={(value) =>
                    updateField("shipment_type", value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select shipment direction" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="IMPORT">Import</SelectItem>
                    <SelectItem value="EXPORT">Export</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Expected arrival date</Label>
                <Input
                  type="date"
                  value={form.expected_arrival}
                  onChange={(e) =>
                    updateField("expected_arrival", e.target.value)
                  }
                />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label>Cargo description *</Label>
                <Textarea
                  placeholder="Briefly describe the goods being shipped..."
                  value={form.cargo_description}
                  onChange={(e) =>
                    updateField("cargo_description", e.target.value)
                  }
                  rows={3}
                  required
                />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card">
            <div className="flex items-center gap-3 border-b border-border p-5 sm:p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange/10 text-orange">
                <Container size={20} />
              </div>
              <div>
                <h2 className="font-semibold text-foreground">
                  Container and cargo details
                </h2>
                <p className="text-xs text-muted-foreground">
                  Provide the estimated container quantity and cargo weight.
                </p>
              </div>
            </div>

            <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
              <div className="space-y-2">
                <Label>Container size *</Label>
                <Select
                  value={form.container_size}
                  onValueChange={(value) =>
                    updateField("container_size", value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select container size" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="20FT">20 Feet</SelectItem>
                    <SelectItem value="40FT">40 Feet</SelectItem>
                    <SelectItem value="45FT">45 Feet</SelectItem>
                    <SelectItem value="OTHER">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Number of containers *</Label>
                <Input
                  type="number"
                  min="1"
                  step="1"
                  placeholder="e.g. 2"
                  value={form.container_quantity}
                  onChange={(e) =>
                    updateField("container_quantity", e.target.value)
                  }
                  required
                />
              </div>

              <div className="space-y-2">
                <Label>Estimated gross weight *</Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    min="0.01"
                    step="any"
                    placeholder="e.g. 25000"
                    value={form.gross_weight}
                    onChange={(e) =>
                      updateField("gross_weight", e.target.value)
                    }
                    required
                  />
                  <Select
                    value={form.weight_unit}
                    onValueChange={(value) =>
                      updateField("weight_unit", value)
                    }
                  >
                    <SelectTrigger className="w-24 shrink-0">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="KG">KG</SelectItem>
                      <SelectItem value="TONNE">Tonnes</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card">
            <div className="flex items-center gap-3 border-b border-border p-5 sm:p-6">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-orange/10 text-orange">
                <MapPin size={20} />
              </div>
              <div>
                <h2 className="font-semibold text-foreground">
                  Shipment route
                </h2>
                <p className="text-xs text-muted-foreground">
                  Where is the cargo coming from and going to?
                </p>
              </div>
            </div>

            <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
              <div className="space-y-2">
                <Label>Origin *</Label>
                <Input
                  placeholder="e.g. Lagos Port, Nigeria"
                  value={form.origin}
                  onChange={(e) => updateField("origin", e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label>Destination *</Label>
                <Input
                  placeholder="e.g. Abuja, Nigeria"
                  value={form.destination}
                  onChange={(e) =>
                    updateField("destination", e.target.value)
                  }
                  required
                />
              </div>

              <div className="space-y-2 sm:col-span-2">
                <Label>Additional services or requirements</Label>
                <Textarea
                  placeholder="e.g. Cargo handling, special storage or other requirements (optional)"
                  value={form.additional_services}
                  onChange={(e) =>
                    updateField("additional_services", e.target.value)
                  }
                  rows={3}
                />
              </div>
            </div>
          </section>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-md text-xs leading-5 text-muted-foreground">
              This request is for a cost estimate. Final charges may change
              after verification of shipment details and applicable services.
            </p>

            <Button
              type="submit"
              disabled={loading}
              className="h-12 gap-2 px-6"
            >
              {loading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  Submitting...
                </>
              ) : (
                <>
                  <Send size={16} />
                  Submit quote request
                  <ArrowRight size={16} />
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
