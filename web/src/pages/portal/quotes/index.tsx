
import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Calculator,
  ChevronRight,
  Clock3,
  FileText,
  Home,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Ship,
  Truck,
} from "lucide-react";
import { AppShell, StatusBadge, statusTone } from "@/components/auth-shell";
import { http, type Resp } from "@/lib/httpClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Quote = {
  id: string;
  quote_reference?: string;
  reference?: string;
  shipment_type?: string;
  cargo_description?: string;
  container_size?: string;
  container_quantity?: number | string;
  origin?: string;
  destination?: string;
  status?: string;
  estimated_total?: number | string;
  total_amount?: number | string;
  currency?: string;
  created_at?: string;
  submitted_at?: string;
};

function formatDate(value?: string) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatAmount(amount?: number | string, currency = "NGN") {
  if (amount === undefined || amount === null || amount === "") return null;

  const value = Number(amount);

  if (!Number.isFinite(value)) return null;

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(value);
}

function getStatusLabel(status?: string) {
  if (!status) return "Pending";

  return status
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function PortalQuotesPage() {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const fetchQuotes = async () => {
    try {
      setLoading(true);
      setError("");

      const res = await http.get("/portal/quotes/");
      const resp: Resp = res.data;

      if (resp.error) {
        setError(
          typeof resp.data === "string"
            ? resp.data
            : "Unable to load your quote requests."
        );
        return;
      }

      const data = resp.data as Quote[] | { quotes?: Quote[] } | null;

      if (Array.isArray(data)) {
        setQuotes(data);
      } else {
        setQuotes(data?.quotes ?? []);
      }
    } catch (err: any) {
      setError(
        err?.response?.data?.data ||
          err?.response?.data?.message ||
          "Something went wrong while loading your quotes."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQuotes();
  }, []);

  const filteredQuotes = useMemo(() => {
    return quotes.filter((quote) => {
      const query = search.trim().toLowerCase();

      const matchesSearch =
        !query ||
        [
          quote.quote_reference,
          quote.reference,
          quote.cargo_description,
          quote.origin,
          quote.destination,
          quote.shipment_type,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));

      const matchesStatus =
        statusFilter === "ALL" ||
        (quote.status || "PENDING").toUpperCase() === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [quotes, search, statusFilter]);

  const pendingCount = quotes.filter((quote) =>
    ["PENDING", "PENDING_REVIEW", "UNDER_REVIEW"].includes(
      (quote.status || "PENDING").toUpperCase()
    )
  ).length;

  const approvedCount = quotes.filter((quote) =>
    ["APPROVED", "COMPLETED"].includes(
      (quote.status || "").toUpperCase()
    )
  ).length;

  return (
    <AppShell title="Quotes" eyebrow="PORTAL / QUOTES">
      <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
        <nav className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Link
            to="/portal/dashboard"
            className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
          >
            <Home size={15} />
            Portal
          </Link>
          <ChevronRight size={15} />
          <span className="font-medium text-foreground">Quotes</span>
        </nav>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Quote requests
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage your shipment cost estimates and track their progress.
            </p>
          </div>

          <Button asChild className="h-11 gap-2">
            <Link to="/portal/quotes/new">
              <Plus size={17} />
              Request a Cost Estimate
            </Link>
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">Total requests</p>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange/10 text-orange">
                <FileText size={18} />
              </div>
            </div>
            <p className="mt-3 text-2xl font-bold tabular-nums text-foreground">
              {quotes.length}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              All submitted quote requests
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">Awaiting response</p>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate/10 text-slate">
                <Clock3 size={18} />
              </div>
            </div>
            <p className="mt-3 text-2xl font-bold tabular-nums text-foreground">
              {pendingCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Pending or under review
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">Approved estimates</p>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange/10 text-orange">
                <Calculator size={18} />
              </div>
            </div>
            <p className="mt-3 text-2xl font-bold tabular-nums text-foreground">
              {approvedCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Estimates ready for review
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card">
          <div className="flex flex-col gap-4 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div>
              <h2 className="font-semibold text-foreground">
                All quote requests
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {filteredQuotes.length}{" "}
                {filteredQuotes.length === 1 ? "request" : "requests"} found
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative sm:w-64">
                <Search
                  size={16}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search quotes..."
                  className="h-10 pl-9"
                />
              </div>

              <Select
                value={statusFilter}
                onValueChange={setStatusFilter}
              >
                <SelectTrigger className="h-10 sm:w-44">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All statuses</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="PENDING_REVIEW">Pending review</SelectItem>
                  <SelectItem value="UNDER_REVIEW">Under review</SelectItem>
                  <SelectItem value="APPROVED">Approved</SelectItem>
                  <SelectItem value="REJECTED">Rejected</SelectItem>
                  <SelectItem value="COMPLETED">Completed</SelectItem>
                </SelectContent>
              </Select>

              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-10 w-10 shrink-0"
                onClick={fetchQuotes}
                disabled={loading}
                title="Refresh quotes"
              >
                <RefreshCw
                  size={16}
                  className={loading ? "animate-spin" : ""}
                />
              </Button>
            </div>
          </div>

          {error && (
            <div className="m-4 flex flex-col gap-3 rounded-xl border border-carmine/30 bg-carmine/10 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-foreground">{error}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchQuotes}
                disabled={loading}
              >
                Try again
              </Button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4 p-5">
              {[1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-20 animate-pulse rounded-xl bg-muted"
                />
              ))}
            </div>
          ) : filteredQuotes.length === 0 ? (
            <div className="flex flex-col items-center px-5 py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-orange/10 text-orange">
                <FileText size={25} />
              </div>
              <h3 className="mt-4 font-semibold text-foreground">
                {quotes.length === 0
                  ? "No quote requests yet"
                  : "No matching quotes"}
              </h3>
              <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">
                {quotes.length === 0
                  ? "Request a shipment cost estimate to get started. Your submitted requests will appear here."
                  : "Try changing your search or status filter."}
              </p>
              {quotes.length === 0 && (
                <Button asChild className="mt-5 gap-2">
                  <Link to="/portal/quotes/new">
                    <Plus size={16} />
                    Request a Cost Estimate
                  </Link>
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[850px] text-left">
                  <thead>
                    <tr className="border-b border-border bg-muted/30 text-xs text-muted-foreground">
                      <th className="px-5 py-4 font-medium">Quote reference</th>
                      <th className="px-5 py-4 font-medium">Shipment</th>
                      <th className="px-5 py-4 font-medium">Route</th>
                      <th className="px-5 py-4 font-medium">Containers</th>
                      <th className="px-5 py-4 font-medium">Submitted</th>
                      <th className="px-5 py-4 font-medium">Status</th>
                      <th className="px-5 py-4 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredQuotes.map((quote) => (
                      <tr
                        key={quote.id}
                        className="transition-colors hover:bg-muted/20"
                      >
                        <td className="px-5 py-4">
                          <p className="font-semibold text-foreground">
                            {quote.quote_reference ||
                              quote.reference ||
                              `QT-${quote.id.slice(0, 8).toUpperCase()}`}
                          </p>
                          <p className="mt-1 max-w-48 truncate text-xs text-muted-foreground">
                            {quote.cargo_description || "Cargo description unavailable"}
                          </p>
                        </td>
                        <td className="px-5 py-4">
                          <p className="text-sm font-medium text-foreground">
                            {quote.shipment_type || "—"}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {quote.container_size || "—"}
                          </p>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2 text-sm text-foreground">
                            <span className="max-w-24 truncate">
                              {quote.origin || "—"}
                            </span>
                            <ArrowRight
                              size={13}
                              className="shrink-0 text-muted-foreground"
                            />
                            <span className="max-w-24 truncate">
                              {quote.destination || "—"}
                            </span>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-sm text-foreground">
                          {quote.container_quantity ?? "—"}
                        </td>
                        <td className="px-5 py-4 text-sm text-muted-foreground">
                          {formatDate(quote.submitted_at || quote.created_at)}
                        </td>
                        <td className="px-5 py-4">
                          <StatusBadge
                            label={getStatusLabel(quote.status)}
                            tone={statusTone(quote.status || "PENDING")}
                          />
                        </td>
                        <td className="px-5 py-4 text-right">
                          <Button asChild variant="outline" size="sm" className="gap-2">
                            <Link to={`/portal/quotes/${quote.id}`}>
                              View details
                              <ArrowRight size={14} />
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="divide-y divide-border md:hidden">
                {filteredQuotes.map((quote, index) => (
                  <motion.div
                    key={quote.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: index * 0.04 }}
                    className="space-y-4 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">
                          {quote.quote_reference ||
                            quote.reference ||
                            `QT-${quote.id.slice(0, 8).toUpperCase()}`}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatDate(quote.submitted_at || quote.created_at)}
                        </p>
                      </div>
                      <StatusBadge
                        label={getStatusLabel(quote.status)}
                        tone={statusTone(quote.status || "PENDING")}
                      />
                    </div>

                    <div>
                      <p className="line-clamp-2 text-sm font-medium text-foreground">
                        {quote.cargo_description || "Cargo description unavailable"}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {quote.shipment_type || "—"} · {quote.container_quantity ?? "—"} container(s) · {quote.container_size || "—"}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <MapPin size={14} className="shrink-0" />
                      <span className="min-w-0 truncate">
                        {quote.origin || "—"}
                      </span>
                      <ArrowRight size={13} className="shrink-0" />
                      <span className="min-w-0 truncate">
                        {quote.destination || "—"}
                      </span>
                    </div>

                    <Button asChild variant="outline" className="w-full gap-2">
                      <Link to={`/portal/quotes/${quote.id}`}>
                        View quote details
                        <ArrowRight size={15} />
                      </Link>
                    </Button>
                  </motion.div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </AppShell>
  );
}
