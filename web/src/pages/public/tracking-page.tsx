import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "@/components/router-link";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  ChevronLeft,
  Clock3,
  MapPin,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";
import { PublicFrame, PublicKicker, PublicStatus } from "@/components/public-shell";

type TrackingEvent = {
  label: string;
  occurred_at: string;
};

type TrackingRecord = {
  terminal_reference: string;
  matched_container: string | null;
  status_label: string;
  status_tone: "success" | "warning" | "info";
  updated_at: string;
  next_step: string;
  timeline: TrackingEvent[];
};

const initialReference = new URLSearchParams(window.location.search).get("ref") ?? "";
const iso6346LetterValues: Record<string, number> = {
  A: 10, B: 12, C: 13, D: 14, E: 15, F: 16, G: 17, H: 18, I: 19,
  J: 20, K: 21, L: 23, M: 24, N: 25, O: 26, P: 27, Q: 28, R: 29,
  S: 30, T: 31, U: 32, V: 34, W: 35, X: 36, Y: 37, Z: 38,
};

function isValidISO6346Container(reference: string) {
  if (!/^[A-Z]{4}\d{7}$/.test(reference)) return true;
  const weights = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512];
  const sum = [...reference.slice(0, 10)].reduce((total, character, index) => {
    const value = /\d/.test(character) ? Number(character) : iso6346LetterValues[character] ?? 0;
    return total + value * (weights[index] ?? 0);
  }, 0);
  const expected = sum % 11 === 10 ? 0 : sum % 11;
  return expected === Number(reference[10]);
}

function formatRecordedTime(value: string) {
  if (!value) return "Time not recorded";
  return value.replace("T", " ").slice(0, 16);
}

export default function TrackingPage() {
  const [value, setValue] = useState(initialReference);
  const [record, setRecord] = useState<TrackingRecord | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const trackReference = useCallback(async (reference: string) => {
    const cleaned = reference.trim().toUpperCase();
    setValue(cleaned);
    setRecord(null);
    setError("");
    if (!cleaned) {
      setError("Enter a container, bill of lading, or terminal reference.");
      return;
    }
    if (!isValidISO6346Container(cleaned)) {
      setError("That container number does not pass the ISO 6346 check digit. Check the last digit and try again.");
      return;
    }

    setLoading(true);
    try {
      const response = await http.get("/public/tracking/", {
        params: { ref: cleaned },
        showLoading: false,
      });
      const result = response.data as Resp;
      const data = result.code as TrackingRecord | null;
      if (result.error || !data || !data.status_label || !Array.isArray(data.timeline)) {
        throw new Error(String(result.data || result.message || "We couldn't find that reference."));
      }
      setRecord(data);
    } catch (requestError) {
      const responseData = (requestError as { response?: { data?: Resp } }).response?.data;
      const responseMessage = responseData?.data;
      setError(
        typeof responseMessage === "string"
          ? responseMessage
          : requestError instanceof Error
            ? requestError.message
            : "Tracking is temporarily unavailable. Please try again shortly.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialReference) void trackReference(initialReference);
  }, [trackReference]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void trackReference(value);
  };

  return (
    <PublicFrame>
      <main className="mx-auto max-w-5xl px-5 py-12 lg:px-8 lg:py-20">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_.8fr] lg:items-end">
          <div>
            <PublicKicker>Public cargo tracking</PublicKicker>
            <h1 className="mt-3 font-display text-4xl font-bold leading-[1.05] text-ink sm:text-5xl">
              Know where your <span className="text-orange">cargo stands.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-ink-soft">
              Look up a container number, bill of lading, or TRÏNŪ terminal reference. Public tracking
              shows movement status while protecting commercial and consignee details.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              ["Live", "terminal status"],
              ["Safe", "public details"],
              ["Clear", "next step"],
            ].map(([value, label]) => (
              <div key={label} className="rounded-xl bg-sand p-3 ring-1 ring-line">
                <p className="font-display text-xl font-bold text-ink">{value}</p>
                <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-soft">
                  {label}
                </p>
              </div>
            ))}
          </div>
        </div>

        <section className="mt-10 overflow-hidden rounded-2xl bg-paper shadow-xl ring-1 ring-line">
          <div className="border-b border-line bg-sand p-5 sm:p-7">
            <div className="flex items-center gap-2">
              <div className="grid size-8 place-items-center rounded-md bg-orange text-white">
                <Search className="size-4" />
              </div>
              <p className="font-mono text-[13px] font-bold uppercase tracking-[0.16em] text-orange">
                Track a shipment
              </p>
            </div>
            <form onSubmit={submit} className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto]">
              <div>
                <label
                  htmlFor="tracking-ref"
                  className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-soft"
                >
                  Container, BL, or terminal reference
                </label>
                <Input
                  id="tracking-ref"
                  value={value}
                  onChange={(event) => {
                    setValue(event.target.value);
                    setRecord(null);
                    setError("");
                  }}
                  className="mt-2 h-12 border-line bg-paper font-mono text-sm text-ink"
                  placeholder="Enter your reference"
                  autoComplete="off"
                />
                <p className="mt-2 text-[11px] text-ink-soft">Container numbers in ISO 6346 format are check-digit validated.</p>
              </div>
              <Button
                type="submit"
                disabled={loading}
                className="h-12 self-end bg-orange text-white hover:bg-orange-deep"
              >
                {loading ? "Checking…" : "Track cargo"} <ArrowRight />
              </Button>
            </form>
            {error && (
              <p
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-md bg-carmine/10 px-3 py-2 text-sm text-carmine ring-1 ring-carmine/25"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                {error}
              </p>
            )}
          </div>

          {record && <TrackingResult record={record} onReset={() => {
            setRecord(null);
            setValue("");
            setError("");
          }} />}
        </section>

        <Link to="/" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-orange">
          <ChevronLeft className="size-4" /> Back to TRÏNŪ
        </Link>
      </main>
    </PublicFrame>
  );
}

function TrackingResult({ record, onReset }: { record: TrackingRecord; onReset: () => void }) {
  const timeline = record.timeline;

  return (
    <div>
      <div className="relative overflow-hidden bg-slate p-5 text-sand sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-orange/25 blur-3xl"
        />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.15em] text-sand/60">
              {record.terminal_reference || "Terminal reference pending"}
              {record.matched_container ? ` · ${record.matched_container}` : ""}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <h2 className="font-display text-2xl font-bold text-sand sm:text-3xl">
                {record.status_label}
              </h2>
              <PublicStatus label="Current status" tone={record.status_tone} />
            </div>
            <p className="mt-3 max-w-lg text-sm leading-6 text-sand/75">
              This view contains operational status only. Customs decisions remain with Customs.
            </p>
          </div>
          <div className="rounded-lg bg-sand/5 p-3 ring-1 ring-sand/15">
            <div className="flex items-center gap-2">
              <Clock3 className="size-4 text-orange" />
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-sand/60">
                  Last updated
                </p>
                <p className="mt-0.5 font-mono text-xs text-sand">{formatRecordedTime(record.updated_at)}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_260px]">
        <div>
          <p className="mb-5 font-mono text-[11px] uppercase tracking-[0.16em] text-orange">
            Recorded movement history
          </p>
          <div className="relative space-y-6 before:absolute before:bottom-4 before:left-[12px] before:top-4 before:w-px before:bg-line">
            {timeline.map((event, index) => (
              <TimelineItem
                key={`${event.occurred_at}-${index}`}
                label={event.label}
                date={formatRecordedTime(event.occurred_at)}
                complete={index < timeline.length - 1}
                active={index === timeline.length - 1}
              />
            ))}
          </div>
        </div>

        <aside className="h-fit space-y-4">
          <div className="rounded-xl bg-paper p-4 ring-1 ring-line">
            <div className="flex items-center gap-2">
              <Boxes className="size-4 text-orange" />
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-orange">
                Next expected step
              </p>
            </div>
            <p className="mt-3 text-sm font-semibold leading-6 text-ink">{record.next_step}</p>
            <p className="mt-2 text-xs leading-5 text-ink-soft">
              Timing depends on required documents, terminal obligations, and applicable authorisations.
            </p>
          </div>
          <div className="rounded-xl bg-sand p-4 ring-1 ring-line">
            <div className="flex items-center gap-2">
              <MapPin className="size-4 text-orange" />
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-orange">
                Public view protects
              </p>
            </div>
            <ul className="mt-4 space-y-2 text-xs leading-5 text-ink-soft">
              <li className="flex items-start gap-2"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-ink-soft/40" />Consignee and contact details</li>
              <li className="flex items-start gap-2"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-ink-soft/40" />Cargo value and invoice amounts</li>
              <li className="flex items-start gap-2"><span className="mt-1.5 size-1 shrink-0 rounded-full bg-ink-soft/40" />Exact storage position and goods description</li>
            </ul>
          </div>
        </aside>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line p-5 sm:p-7">
        <p className="max-w-md text-xs leading-5 text-ink-soft">
          Sign in to the stakeholder portal for documents, charges, and release readiness.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="border-line bg-paper text-ink hover:bg-sand" onClick={onReset}>
            Track another shipment
          </Button>
          <Link to="/portal">
            <Button className="bg-orange text-white hover:bg-orange-deep">
              Open portal <ArrowRight />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

function TimelineItem({
  label,
  date,
  complete,
  active,
}: {
  label: string;
  date: string;
  complete?: boolean;
  active?: boolean;
}) {
  return (
    <div className="relative flex gap-4">
      <span
        className={`relative z-10 mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border-2 bg-paper ${
          complete ? "border-orange" : active ? "border-orange ring-4 ring-orange/20" : "border-line"
        }`}
      >
        {complete && <Check className="size-2.5 text-orange" />}
        {active && <span className="size-1.5 rounded-full bg-orange" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className={`text-sm font-semibold ${!complete && !active ? "text-ink-soft" : "text-ink"}`}>
            {label}
          </p>
          {active && (
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-orange">Current</span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
          <span className="font-mono">{date}</span>
          <span className="inline-flex items-center gap-1"><MapPin className="size-3" />Abuja terminal</span>
        </div>
      </div>
    </div>
  );
}
