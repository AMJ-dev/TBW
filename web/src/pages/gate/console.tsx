import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock3,
  Container,
  LoaderCircle,
  ChevronRight,
  Home,
  RefreshCw,
  ScanLine,
  Search,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserRound,
  X,
  Hash,
  FileText,
  Package,
  CalendarDays,
  Building2,
  Scale,
  BadgeCheck,
  Activity,
  MapPin,
  Paperclip,
  Trash2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { AppShell, StatusBadge, statusTone } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";
import { cn } from "@/lib/utils";
import { format_currency, resolveSrc } from "@/lib/functions";

type GateDirection = "in" | "out";
type GateDecision = "ADMIT" | "REFER" | "REJECT";
type Readiness = "Ready" | "Needs verification" | "Not ready" | "Active";

interface GateLane {
  id: string;
  code: string;
  name: string;
  direction: "IN" | "OUT" | "BOTH";
  gate_name: string;
  description: string;
  status: string;
}

interface QueuedTruck {
  id: string;
  gatePassId: string;
  passCode: string;
  passType: string;
  passStatus: string;
  issuedAt: string;
  issuedBy: string;
  passUpdatedAt: string;
  
  appointmentId: string;
  appointmentRef: string;
  appointmentDate: string;
  slotTime: string;
  appointmentStatus: string;
  
  plate: string;
  vehicleDetails: Record<string, unknown>;
  
  driverId: string;
  driverName: string;
  driverPhone: string;
  driverDetails: Record<string, unknown>;
  
  organizationName: string;
  organizationDetails: Record<string, unknown>;
  
  containerNos: string[];
  containerDetails: Record<string, unknown>[];
  containerCount: number;
  
  used: boolean;
  readiness: Readiness;
  statusLabel: string;
  latestDecision: string;
  notes: string;
  
  checks: {
    vehicle: boolean;
    driver: boolean;
    appointment: boolean;
    cargo: boolean;
    financial: boolean;
    release: boolean;
  };
  
  holds: string[];
  directionLabel: string;
  consignment: string;
}

const MAX_ATTEMPTS = 3;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function getString(item: Record<string, unknown> | null | undefined, ...keys: string[]): string {
  if (!item) return "";
  for (const key of keys) {
    const value = item[key];
    if (value !== undefined && value !== null) {
      return String(value);
    }
  }
  return "";
}

function getBoolean(item: Record<string, unknown> | null | undefined, ...keys: string[]): boolean {
  if (!item) return false;
  for (const key of keys) {
    const value = item[key];
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value === 1;
    if (typeof value === "string") {
      return ["1", "true", "yes", "passed", "clear", "ready"].includes(value.toLowerCase());
    }
  }
  return false;
}

function getObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function getObjectArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is Record<string, unknown> => entry !== null && typeof entry === "object" && !Array.isArray(entry))
    : [];
}

function getStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    const result: string[] = [];
    for (const entry of value) {
      if (typeof entry === "string" || typeof entry === "number") {
        const text = String(entry).trim();
        if (text) result.push(text);
        continue;
      }
      if (typeof entry === "object" && entry !== null) {
        const item = entry as Record<string, unknown>;
        const container = item["container_no"] ?? item["containerNo"] ?? item["number"];
        if (typeof container === "string" || typeof container === "number") {
          const text = String(container).trim();
          if (text) result.push(text);
        }
      }
    }
    return result;
  }
  if (typeof value === "string") {
    return value.split(",").map((e) => e.trim()).filter(Boolean);
  }
  return [];
}

function extractGateLanes(resp: Resp): GateLane[] {
  const payload = resp.code ?? resp.data;

  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object"
      ? (
          (payload as Record<string, unknown>)["items"] ??
          (payload as Record<string, unknown>)["gate_lanes"] ??
          (payload as Record<string, unknown>)["results"] ??
          (payload as Record<string, unknown>)["data"]
        )
      : [];

  if (!Array.isArray(list)) return [];

  return list
    .filter(
      (item): item is Record<string, unknown> =>
        item !== null && typeof item === "object" && !Array.isArray(item),
    )
    .map((item) => ({
      id: getString(item, "id"),
      code: getString(item, "code"),
      name: getString(item, "name"),
      direction: getString(item, "direction").toUpperCase() as GateLane["direction"],
      gate_name: getString(item, "gate_name"),
      description: getString(item, "description"),
      status: getString(item, "status"),
    }))
    .filter((lane) => lane.id && lane.status.toLowerCase() === "active");
}

function normalizeTruck(item: Record<string, unknown>): QueuedTruck {
  const rawChecks = getObject(item["checks"]);
  const organisation = {
    ...getObject(item["organisation"]),
    organisation_name: getString(getObject(item["organisation"]), "organisation_name", "name") || getString(item, "organisation_name", "organization_name"),
    rc_number: getString(getObject(item["organisation"]), "rc_number") || getString(item, "rc_number"),
    tin: getString(getObject(item["organisation"]), "tin") || getString(item, "tin"),
    verification_status: getString(getObject(item["organisation"]), "verification_status") || getString(item, "organisation_verification_status"),
  };
  const vehicleDetails = {
    ...getObject(item["vehicle"]),
    id: getString(getObject(item["vehicle"]), "id") || getString(item, "vehicle_id"),
    plate: getString(getObject(item["vehicle"]), "plate", "vehicle_plate") || getString(item, "vehicle_plate", "plate"),
    make: getString(getObject(item["vehicle"]), "make") || getString(item, "vehicle_make", "make"),
    model: getString(getObject(item["vehicle"]), "model") || getString(item, "vehicle_model", "model"),
    capacity: getString(getObject(item["vehicle"]), "capacity") || getString(item, "vehicle_capacity", "capacity"),
    transporter: getString(getObject(item["vehicle"]), "transporter") || getString(item, "transporter"),
    status: getString(getObject(item["vehicle"]), "status") || getString(item, "vehicle_status"),
    insurance_expiry: getString(getObject(item["vehicle"]), "insurance_expiry") || getString(item, "insurance_expiry"),
    roadworthiness_expiry: getString(getObject(item["vehicle"]), "roadworthiness_expiry") || getString(item, "roadworthiness_expiry"),
  };
  const driverDetails = {
    ...getObject(item["driver"]),
    id: getString(getObject(item["driver"]), "id") || getString(item, "driver_id"),
    name: getString(getObject(item["driver"]), "name") || getString(item, "driver_name"),
    phone: getString(getObject(item["driver"]), "phone") || getString(item, "driver_phone"),
    licence_number: getString(getObject(item["driver"]), "licence_number", "license_number") || getString(item, "licence_number", "license_number", "driver_licence_number"),
    licence_class: getString(getObject(item["driver"]), "licence_class", "license_class") || getString(item, "licence_class", "license_class"),
    licence_expiry: getString(getObject(item["driver"]), "licence_expiry", "license_expiry") || getString(item, "licence_expiry", "license_expiry"),
    status: getString(getObject(item["driver"]), "status") || getString(item, "driver_status"),
  };
  const appointmentDetails = getObject(item["appointment"]);
  const receivedContainers = getObjectArray(item["containers"]);
  const containerDetails = receivedContainers.length
    ? receivedContainers
    : getStringArray(item["container_nos"] ?? item["containerNos"]).map((container_no) => ({ container_no }));

  const containers = getStringArray(item["container_nos"] ?? item["containerNos"] ?? item["containers"]);
  const actualContainerNos = containerDetails
    .map((c) => getString(c, "container_no", "containerNo", "number", "shipment_container_no"))
    .filter(Boolean);
  const containerNos = containers.length ? containers : actualContainerNos;

  const readinessValue = getString(item, "readiness", "cargo_readiness").trim().toLowerCase();
  let readiness: Readiness = "Needs verification";
  if (readinessValue === "ready") readiness = "Ready";
  else if (readinessValue === "not ready") readiness = "Not ready";
  else if (readinessValue === "active") readiness = "Active";

  const passStatus = getString(item, "pass_status", "passStatus", "status");
  const latestDecision = getString(item, "latest_decision", "latest_gate_in_decision").toUpperCase();
  const used = getBoolean(item, "used");

  const statusLabel = getString(item, "status_label", "statusLabel") || (() => {
    const normalizedStatus = passStatus.trim().toLowerCase();
    if (normalizedStatus === "redeemed") return "Redeemed";
    if (normalizedStatus === "revoked") return "Revoked";
    if (getBoolean(item, "pass_expired", "passExpired")) return "Expired";
    if (used) return "Used";
    if (latestDecision === "REJECT") return "Rejected";
    if (latestDecision === "REFER") return "Referred";
    return normalizedStatus ? normalizedStatus.charAt(0).toUpperCase() + normalizedStatus.slice(1) : "Unknown";
  })();

  const rawHolds = getStringArray(item["holds"] ?? item["hold_reasons"]);
  const driverName = getString(driverDetails, "name") || "—";
  const driverPhone = getString(driverDetails, "phone") || "—";
  const plate = getString(vehicleDetails, "plate") || "—";
  const orgName = getString(organisation, "organisation_name") || "—";

  return {
    id: getString(item, "id", "gate_pass_id"),
    gatePassId: getString(item, "gate_pass_id", "id"),
    passCode: getString(item, "pass_code", "passCode"),
    passType: getString(item, "pass_type", "passType", "purpose", "type"),
    passStatus,
    issuedAt: getString(item, "issued_at"),
    issuedBy: getString(item, "issued_by"),
    passUpdatedAt: getString(item, "pass_updated_at"),

    appointmentId: getString(item, "appointment_id") || getString(appointmentDetails, "id"),
    appointmentRef: getString(appointmentDetails, "booking_ref") || getString(item, "appointment_reference", "appointment_ref"),
    appointmentDate: getString(appointmentDetails, "appointment_date") || getString(item, "appointment_date"),
    slotTime: getString(appointmentDetails, "slot_time") || getString(item, "slot_time"),
    appointmentStatus: getString(appointmentDetails, "status") || getString(item, "appointment_status"),

    plate,
    vehicleDetails,

    driverId: getString(driverDetails, "id"),
    driverName,
    driverPhone,
    driverDetails,

    organizationName: orgName,
    organizationDetails: organisation,

    containerNos,
    containerDetails,
    containerCount: Number(item["container_count"] ?? containerNos.length),

    used,
    readiness,
    statusLabel,
    latestDecision,
    notes: getString(item, "readiness_notes", "notes"),

    checks: {
      vehicle: getBoolean(rawChecks, "vehicle", "vehicle_eligible"),
      driver: getBoolean(rawChecks, "driver", "driver_eligible"),
      appointment: getBoolean(rawChecks, "appointment", "appointment_valid"),
      cargo: getBoolean(rawChecks, "cargo", "cargo_ready"),
      financial: getBoolean(rawChecks, "financial", "financial_clearance"),
      release: getBoolean(rawChecks, "release", "release_authorised"),
    },

    holds: rawHolds,
    directionLabel: getString(item, "direction"),
    consignment: getString(item, "shipment_reference", "consignment_reference"),
  };
}

function extractQueue(resp: Resp): QueuedTruck[] {
  const payload = resp.code ?? resp.data;
  if (Array.isArray(payload)) return payload.map((item) => normalizeTruck(item as Record<string, unknown>));

  if (payload && typeof payload === "object") {
    const list = (payload as Record<string, unknown>)["items"] ?? 
      (payload as Record<string, unknown>)["queue"] ?? 
      (payload as Record<string, unknown>)["results"];
    if (Array.isArray(list)) return list.map((item) => normalizeTruck(item as Record<string, unknown>));
  }
  return [];
}

export default function GateConsolePage({ direction }: { direction?: GateDirection } = {}) {
  const location = useLocation();
  const resolvedDirection: GateDirection = direction ?? (location.pathname.endsWith("/out") ? "out" : "in");
  return <GateConsole key={resolvedDirection} direction={resolvedDirection} />;
}

export function GateInPage() {
  return <GateConsolePage direction="in" />;
}

export function GateOutPage() {
  return <GateConsolePage direction="out" />;
}

function GateConsole({ direction }: { direction: GateDirection }) {
  const isGateIn = direction === "in";
  const queueEndpoint = isGateIn ? "gate/in/queue/" : "gate/out/queue/";

  const [queue, setQueue] = useState<QueuedTruck[]>([]);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState<QueuedTruck | null>(null);
  const [decision, setDecision] = useState<GateDecision | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [gateEvidence, setGateEvidence] = useState<File | null>(null);
  const [overrideReason, setOverrideReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [gateLanes, setGateLanes] = useState<GateLane[]>([]);
  const [selectedGateLaneId, setSelectedGateLaneId] = useState("");
  const [lanesLoading, setLanesLoading] = useState(false);
  
  
  const requestRef = useRef(0);
  const submitLock = useRef(false);

  const loadGateLanes = useCallback(async () => {
    setLanesLoading(true);

    try {
      const response = await http.post("/admin/config/gate-lanes/", {
        where: isGateIn ? "in" : "out",
      });

      const resp: Resp = response.data;

      if (resp.error) {
        throw new Error(String(resp.data || "Could not load gate lanes."));
      }

      const lanes = extractGateLanes(resp).filter((lane) => {
        const laneDirection = lane.direction.toUpperCase();
        return laneDirection === "BOTH" || laneDirection === (isGateIn ? "IN" : "OUT");
      });
      console.log(lanes);
      setGateLanes(lanes);
      setSelectedGateLaneId((current) =>
        lanes.some((lane) => lane.id === current) ? current : "",
      );
    } catch (error: unknown) {
      setGateLanes([]);
      setSelectedGateLaneId("");
      toast.error(
        error instanceof Error ? error.message : "Could not load gate lanes.",
      );
    } finally {
      setLanesLoading(false);
    }
  }, [isGateIn]);

  useEffect(() => {
    void loadGateLanes();
  }, [loadGateLanes]);

  const loadQueue = useCallback(async (manual = false) => {
    const requestId = ++requestRef.current;
    if (manual) setRetrying(true);
    else setLoading(true);
    setLoadError(null);

    let message = "Could not load the gate queue.";

    try {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
          const response = await http.get(queueEndpoint);
          const resp: Resp = response.data;
          if (resp.error) throw new Error(String(resp.data || message));
          const result = extractQueue(resp);
          if (requestRef.current === requestId) {
            setQueue(result);
            setLoadError(null);
          }
          return;
        } catch (error: unknown) {
          message = error instanceof Error ? error.message : message;
          if (attempt < MAX_ATTEMPTS) await wait(attempt * 1000);
        }
      }
      if (requestRef.current === requestId) setLoadError(message);
      toast.error("Unable to load the queue after 3 attempts.");
    } finally {
      if (requestRef.current === requestId) {
        setLoading(false);
        setRetrying(false);
      }
    }
  }, [queueEndpoint]);

  useEffect(() => {
    void loadQueue();
    return () => { requestRef.current++; };
  }, [loadQueue]);

  const filteredQueue = useMemo(() => {
    const query = search.trim().toLowerCase();
    return queue.filter((truck) => {
      const matchesQuery = !query || [
        truck.plate, truck.passCode, truck.appointmentRef, truck.driverName, truck.driverPhone, truck.organizationName, ...truck.containerNos
      ].some((value) => value?.toLowerCase().includes(query));
      const matchesFilter = filter === "ALL" || truck.statusLabel.toLowerCase() === filter.toLowerCase();
      return matchesQuery && matchesFilter;
    });
  }, [queue, search, filter]);

  const readyCount = queue.filter((t) => t.readiness === "Ready" || t.readiness === "Active").length;
  const verificationCount = queue.filter((t) => t.readiness === "Needs verification").length;
  const blockedCount = queue.filter((t) => t.readiness === "Not ready").length;

  const clearActive = () => {
    if (submitting) return;
    setActive(null);
    setDecision(null);
    setDecisionReason("");
    setOverrideReason("");
    setGateEvidence(null);
    setLookupError(null);
  };

  const findTruck = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = search.trim();
    if (query.length < 2) {
      toast.error("Enter a vehicle plate or gate-pass reference.");
      return;
    }
    setLookupLoading(true);
    setLookupError(null);

    try {
      const response = await http.post("gate/passes/verify/", { direction, q: query });
      const resp: Resp = response.data;
      if (resp.error) throw new Error(String(resp.data || "No matching booking or gate pass found."));
      if (!resp.code || typeof resp.code !== "object") throw new Error("The verification API returned no pass details.");
      
      const truck = normalizeTruck(resp.code as Record<string, unknown>);
      if (!truck.id) throw new Error("The verification response is missing its record ID.");
      
      setActive(truck);
      setDecision(null);
      setDecisionReason("");
      setOverrideReason("");
      setGateEvidence(null);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Could not verify the gate pass.";
      setLookupError(message);
      toast.error(message);
    } finally {
      setLookupLoading(false);
    }
  };

  const submitDecision = async () => {
    if (!active || !decision || submitLock.current) return;

    if (!selectedGateLaneId) {
      toast.error("Select a gate lane before recording the decision.");
      return;
    }
    if ((decision === "REFER" || decision === "REJECT") && decisionReason.trim().length < 5) {
      toast.error("Provide a reason of at least 5 characters.");
      return;
    }
    const overrideNeeded = decision === "ADMIT" && active.readiness !== "Ready" && active.readiness !== "Active";
    if (overrideNeeded && overrideReason.trim().length < 5) {
      toast.error("A supervisor override reason is required.");
      return;
    }

    submitLock.current = true;
    setSubmitting(true);

    try {
      const decisionData = {
        direction,
        record_id: active.id,
        gate_pass_id: active.gatePassId,
        pass_code: active.passCode,
        gate_lane_id: selectedGateLaneId,
        decision,
        reason: decisionReason.trim(),
        override_reason: overrideReason.trim(),
      };

      const response = isGateIn && decision === "ADMIT"
        ? await (() => {
            const payload = new FormData();
            Object.entries(decisionData).forEach(([key, value]) => payload.append(key, String(value)));
            payload.append("document_type", "GATE_IN_EVIDENCE");
            if (gateEvidence) payload.append("gate_in_evidence", gateEvidence);
            return http.post("gate/decision/", payload, {
              headers: { "Content-Type": "multipart/form-data" },
            });
          })()
        : await http.post("gate/decision/", decisionData);
      const resp: Resp = response.data;
      if (resp.error) throw new Error(String(resp.data || "The gate decision was not accepted."));
      
      toast.success(resp.data ? String(resp.data) : `${decision} recorded successfully.`);
      setActive(null);
      setDecision(null);
      setDecisionReason("");
      setOverrideReason("");
      setGateEvidence(null);
      await loadQueue(true);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Could not record the gate decision.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  const checksPassed = isGateIn 
    ? (active?.checks.vehicle && active?.checks.driver && active?.checks.appointment && active?.checks.cargo)
    : (active?.checks.vehicle && active?.checks.driver && active?.checks.release && active?.checks.financial);

  return (
    <AppShell title={isGateIn ? "Gate In" : "Gate Out"} eyebrow={isGateIn ? "Gate Control · Inbound" : "Gate Control · Outbound"}>
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: "easeOut" }} className="space-y-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-ink-soft">
          <Link to="/" className="inline-flex items-center gap-1.5 rounded-md transition-colors hover:text-orange-deep">
            <Home className="size-3.5" />
            Home
          </Link>
          <ChevronRight className="size-3.5 opacity-50" />
          <span className="text-ink-soft">Operations</span>
          <ChevronRight className="size-3.5 opacity-50" />
          <span className="font-medium text-ink">{isGateIn ? "Gate In" : "Gate Out"}</span>
        </nav>

        <motion.header initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05, duration: 0.35 }} className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Gate control · {isGateIn ? "Inbound" : "Outbound"}</p>
            <h2 className="mt-1 font-display text-2xl font-bold text-ink sm:text-3xl">
              {isGateIn ? "Verify and admit vehicles" : "Verify and clear departures"}
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-soft">
              {isGateIn ? "Verify the pass, appointment, vehicle, driver and cargo readiness before admission." : "Verify release authority, applicable clearances, seals and loaded quantities before departure."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={loading || retrying} onClick={() => void loadQueue(true)} className="border-line bg-paper text-ink">
              {loading || retrying ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : <RefreshCw className="mr-2 size-4" />}
              Refresh queue
            </Button>
          </div>
        </motion.header>

        <motion.div variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07 } } }} initial="hidden" animate="show" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <GateStat label="Queue" value={String(queue.length)} detail="Records returned by server" icon={Truck} tone="info" />
          <GateStat label="Ready" value={String(readyCount)} detail="Marked ready by the server" icon={ShieldCheck} tone="success" />
          <GateStat label="Needs verification" value={String(verificationCount)} detail="Review before proceeding" icon={Clock3} tone="warning" />
          <GateStat label="Not ready" value={String(blockedCount)} detail="Resolve blockers" icon={ShieldAlert} tone="critical" />
        </motion.div>

        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12, duration: 0.4 }} whileHover={{ y: -1 }} className="rounded-2xl bg-paper p-5 shadow-sm ring-1 ring-line/80 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-lg bg-orange/10 text-orange-deep">
              <ScanLine className="size-5" />
            </div>
            <div>
              <h3 className="font-semibold text-ink">Verify gate pass or vehicle</h3>
              <p className="mt-1 text-xs text-ink-soft">Scan a QR code using your scanner integration, or enter the pass reference or plate below.</p>
            </div>
          </div>
          <form onSubmit={findTruck} className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Enter pass reference or vehicle plate" className="h-12 border-line bg-sand font-mono text-sm uppercase text-ink" />
            <Button type="submit" disabled={lookupLoading} className="h-12 bg-orange px-5 text-white hover:bg-orange-deep">
              {lookupLoading ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : <Search className="mr-2 size-4" />}
              Verify
            </Button>
          </form>
          {lookupError && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"><p>{lookupError}</p></div>
          )}
        </motion.section>

        <AnimatePresence mode="wait">
          {active ? (
            <motion.section key="review" initial={{ opacity: 0, y: 16, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }} className="rounded-2xl bg-paper shadow-sm ring-1 ring-line">
              
              {/* Premium Header */}
              <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-slate/5 p-5 sm:p-6">
                <div>
                  <div className="flex items-center gap-3">
                    <div className="grid size-12 place-items-center rounded-xl bg-orange/10 text-orange-deep">
                      <Truck className="size-6" />
                    </div>
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-ink-soft">Verified Movement Record</p>
                      <h3 className="font-display text-2xl font-bold text-ink">{active.plate}</h3>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <StatusBadge label={active.statusLabel} tone={statusTone(active.statusLabel)} />
                    <StatusBadge label={active.readiness} tone={active.readiness === "Ready" || active.readiness === "Active" ? "success" : active.readiness === "Not ready" ? "critical" : "warning"} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-ink-soft">Gate Pass</p>
                  <p className="mt-1 font-mono text-sm font-semibold text-ink">{active.passCode}</p>
                  <Button variant="outline" disabled={submitting} onClick={clearActive} className="mt-3 border-line bg-paper text-ink">
                    <X className="mr-2 size-4" /> Close review
                  </Button>
                </div>
              </header>

              <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.2fr_.8fr]">
                <div className="space-y-5">
                  
                  {/* Organisation Section */}
                  {active.organizationDetails && Object.keys(active.organizationDetails).length > 0 && (
                    <div className="rounded-xl border border-line bg-sand/30 p-4">
                      <h4 className="mb-3 flex items-center gap-2 font-semibold text-ink">
                        <Building2 className="size-4 text-orange-deep" />
                        Organisation
                      </h4>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <Detail label="Company Name" value={getString(active.organizationDetails, "organisation_name")} />
                        <Detail label="RC Number" value={getString(active.organizationDetails, "rc_number")} />
                        <Detail label="TIN" value={getString(active.organizationDetails, "tin")} />
                        <Detail label="Verification Status" value={getString(active.organizationDetails, "verification_status")} />
                      </div>
                    </div>
                  )}

                  {/* Vehicle & Driver Section */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-line p-4">
                      <h4 className="mb-3 flex items-center gap-2 font-semibold text-ink">
                        <Truck className="size-4 text-orange-deep" />
                        Vehicle
                      </h4>
                      <div className="space-y-3">
                        <Detail label="Plate Number" value={getString(active.vehicleDetails, "plate")} mono />
                        <Detail label="Make & Model" value={`${getString(active.vehicleDetails, "make")} ${getString(active.vehicleDetails, "model")}`} />
                        <Detail label="Capacity" value={getString(active.vehicleDetails, "capacity")} />
                        <Detail label="Transporter" value={getString(active.vehicleDetails, "transporter")} />
                        <Detail label="Vehicle Status" value={getString(active.vehicleDetails, "status")} />
                        <Detail label="Insurance Expiry" value={getString(active.vehicleDetails, "insurance_expiry")} />
                        <Detail label="Roadworthiness Expiry" value={getString(active.vehicleDetails, "roadworthiness_expiry")} />
                      </div>
                    </div>

                    <div className="rounded-xl border border-line p-4">
                      <h4 className="mb-3 flex items-center gap-2 font-semibold text-ink">
                        <UserRound className="size-4 text-orange-deep" />
                        Driver
                      </h4>
                      <div className="space-y-3">
                        <Detail label="Full Name" value={getString(active.driverDetails, "name")} />
                        <Detail label="Phone" value={getString(active.driverDetails, "phone")} mono />
                        <Detail label="Licence No." value={getString(active.driverDetails, "licence_number")} mono />
                        <Detail label="Licence Class" value={getString(active.driverDetails, "licence_class")} />
                        <Detail label="Licence Expiry" value={getString(active.driverDetails, "licence_expiry")} />
                        <Detail label="Driver Status" value={getString(active.driverDetails, "status")} />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-line p-4">
                    <h4 className="mb-3 flex items-center gap-2 font-semibold text-ink">
                      <FileText className="size-4 text-orange-deep" />
                      Verification Documents
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <DocumentLink
                        label="Driver's Licence"
                        path={getString(active.driverDetails, "licence_document")}
                      />
                      <DocumentLink
                        label="Insurance Certificate"
                        path={getString(active.vehicleDetails, "insurance_certificate")}
                      />
                      <DocumentLink
                        label="Roadworthiness Certificate"
                        path={getString(active.vehicleDetails, "roadworthiness_certificate")}
                      />
                    </div>
                  </div>

                  {/* Appointment Section */}
                  <div className="rounded-xl border border-line p-4">
                    <h4 className="mb-3 flex items-center gap-2 font-semibold text-ink">
                      <CalendarDays className="size-4 text-orange-deep" />
                      Appointment
                    </h4>
                    <div className="grid gap-4 sm:grid-cols-3">
                      <Detail label="Booking Ref" value={active.appointmentRef} mono />
                      <Detail label="Date" value={active.appointmentDate} />
                      <Detail label="Time Slot" value={active.slotTime} />
                    </div>
                  </div>

                  {/* Containers Section */}
                  <div className="border-t border-line pt-5">
                    <h4 className="flex items-center gap-2 font-semibold text-ink">
                      <Container className="size-4 text-orange-deep" />
                      Containers ({active.containerCount})
                    </h4>
                    {active.containerDetails.length > 0 ? (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        {active.containerDetails.map((c, i) => (
                          <div key={i} className="rounded-xl border border-line bg-paper p-4 shadow-sm">
                            <div className="flex items-center justify-between border-b border-line pb-2 mb-3">
                              <p className="font-mono text-sm font-bold text-ink">{getString(c, "container_no", "containerNo", "number", "shipment_container_no")}</p>
                              <StatusBadge label={getString(c, "container_status", "status") || "Unknown"} tone={statusTone(getString(c, "container_status", "status"))} />
                            </div>
                            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                              <Detail label="Size" value={getString(c, "size", "container_size", "containerSize")} />
                              <Detail label="Seal No." value={getString(c, "seal_no", "seal_number", "sealNo", "seal")} mono />
                              <Detail label="Packages" value={getString(c, "package_count", "packages", "packageCount")} mono />
                              <Detail label="Gross Wt." value={`${getString(c, "gross_weight", "weight", "grossWeight")} kg`} mono />
                              <Detail label="B/L" value={getString(c, "bill_of_lading", "billOfLading", "bl_number")} mono />
                            </div>
                            {(() => {
                              const items = getObjectArray(c["items"]);
                              return (
                                <div className="mt-4 border-t border-line pt-3">
                                  <div className="mb-3 flex items-center justify-between gap-2">
                                    <p className="text-xs font-semibold text-ink">Declared cargo items</p>
                                    <span className="rounded-full bg-sand px-2 py-1 text-[10px] font-medium text-ink-soft">
                                      {items.length} {items.length === 1 ? "item" : "items"}
                                    </span>
                                  </div>
                                  {items.length > 0 ? (
                                    <div className="space-y-2">
                                      {items.map((cargo, itemIndex) => (
                                        <div key={getString(cargo, "id") || `${getString(cargo, "hs_code")}-${itemIndex}`} className="rounded-lg border border-line bg-sand/40 p-3">
                                          <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="min-w-0 flex-1">
                                              <p className="text-xs font-semibold text-ink">
                                                {getString(cargo, "item_description", "description") || "Unnamed cargo item"}
                                              </p>
                                              <p className="mt-1 text-[10px] text-ink-soft">
                                                {getString(cargo, "tariff_description", "customs_tariff_description") || "Tariff description unavailable"}
                                              </p>
                                            </div>
                                            <div className="shrink-0 rounded-md bg-paper px-2 py-1 text-right">
                                              <p className="text-[9px] uppercase tracking-wider text-ink-soft">HS Code</p>
                                              <p className="font-mono text-xs font-bold text-ink">
                                                {getString(cargo, "hs_code", "hsCode") || "—"}
                                              </p>
                                            </div>
                                          </div>
                                          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                                            <Detail label="Quantity" value={`${getString(cargo, "quantity") || "—"} ${getString(cargo, "unit_of_measure", "unit")}`} />
                                            <Detail label="Unit Value" value={`${format_currency(getString(cargo, "unit_value"), getString(cargo, "currency")) || "—"}`} />
                                            <Detail label="Total Value" value={`${format_currency(getString(cargo, "total_value"), getString(cargo, "currency")) || "—"}`} />
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="rounded-lg bg-sand/50 px-3 py-3 text-xs text-ink-soft">
                                      No declared cargo items were returned for this container.
                                    </p>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {active.containerNos.map((c, i) => (
                          <span key={i} className="rounded-md border border-line bg-sand px-3 py-2 font-mono text-xs text-ink">{c}</span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl bg-sand p-4">
                    <p className="text-sm font-semibold text-ink">Gate pass status</p>
                    <div className="mt-2">
                      <StatusBadge label={active.statusLabel} tone={statusTone(active.statusLabel)} />
                    </div>
                    {active.notes && <p className="mt-2 text-sm text-ink-soft">{active.notes}</p>}
                    {active.holds.length > 0 && (
                      <div className="mt-3 space-y-1">
                        <p className="text-xs font-semibold text-red-700">Recorded holds</p>
                        {active.holds.map((hold, i) => (
                          <p key={i} className="text-xs text-red-700">• {hold}</p>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl border border-line p-4">
                    <p className="text-sm font-semibold text-ink">Verification results</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {(isGateIn
                        ? [
                            ["Vehicle eligible", active.checks.vehicle],
                            ["Driver eligible", active.checks.driver],
                            ["Appointment valid", active.checks.appointment],
                            ["Cargo ready", active.checks.cargo],
                          ]
                        : [
                            ["Vehicle eligible", active.checks.vehicle],
                            ["Driver eligible", active.checks.driver],
                            ["Release authorised", active.checks.release],
                            ["Financial clearance", active.checks.financial],
                          ]
                      ).map(([label, passed]) => (
                        <div key={String(label)} className="flex items-center gap-2 text-xs">
                          {passed ? <ShieldCheck className="size-4 text-teal-deep" /> : <AlertTriangle className="size-4 text-orange-deep" />}
                          <span className="text-ink">{String(label)}</span>
                          <span className="ml-auto text-ink-soft">{passed ? "Passed" : "Unverified"}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-xl border border-line bg-sand/40 p-4">
                    <label
                      htmlFor="gate-lane"
                      className="flex items-center gap-2 text-sm font-semibold text-ink"
                    >
                      <MapPin className="size-4 text-orange-deep" />
                      Gate lane
                    </label>

                    <p className="mt-1 text-xs leading-5 text-ink-soft">
                      Select the physical lane handling this {isGateIn ? "inbound" : "outbound"} movement.
                    </p>

                    <select
                      id="gate-lane"
                      value={selectedGateLaneId}
                      onChange={(event) => setSelectedGateLaneId(event.target.value)}
                      disabled={lanesLoading || submitting}
                      className="mt-3 h-11 w-full rounded-lg border border-line bg-paper px-3 text-sm text-ink outline-none transition focus:border-orange focus:ring-2 focus:ring-orange/20 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      <option value="">
                        {lanesLoading ? "Loading gate lanes..." : "Select a gate lane"}
                      </option>
                      {gateLanes.map((lane) => (
                        <option key={lane.id} value={lane.id}>
                          {lane.code} — {lane.name}
                          {lane.gate_name ? ` (${lane.gate_name})` : ""}
                        </option>
                      ))}
                    </select>

                    {!lanesLoading && gateLanes.length === 0 && (
                      <p className="mt-2 text-xs text-red-600">
                        No active lanes are available for this direction.
                      </p>
                    )}
                  </div>

                  {active.used || active.passStatus.toLowerCase() === "redeemed" ? (
                    <div className="rounded-xl border border-line bg-sand p-4">
                      <p className="font-semibold text-ink">Gate pass already used</p>
                      <p className="mt-1 text-sm text-ink-soft">This pass has already been redeemed. No further gate-in decision is available.</p>
                    </div>
                  ) : (
                    <>
                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-ink-soft">Gate decision</p>
                        <div className="mt-3 grid gap-2">
                          <DecisionButton label="ADMIT" detail={isGateIn ? "Record entry into the terminal." : "Record authorised departure."} icon={Check} tone="success" active={decision === "ADMIT"} onClick={() => setDecision("ADMIT")} />
                          <DecisionButton label="REFER" detail="Send the movement for further verification." icon={AlertTriangle} tone="warning" active={decision === "REFER"} onClick={() => setDecision("REFER")} />
                          <DecisionButton label="REJECT" detail="Reject the attempted movement with a reason." icon={X} tone="critical" active={decision === "REJECT"} onClick={() => setDecision("REJECT")} />
                        </div>
                      </div>

                      {isGateIn && decision === "ADMIT" && (
                        <div className="space-y-3 rounded-xl border border-line bg-sand/40 p-4">
                          <div className="flex items-start gap-2">
                            <Paperclip className="mt-0.5 size-4 shrink-0 text-orange-deep" />
                            <div>
                              <p className="text-sm font-semibold text-ink">Gate-In Evidence</p>
                              <p className="mt-1 text-xs leading-5 text-ink-soft">
                                Upload photographs or documents showing the vehicle and cargo entering the terminal. This is optional and does not affect admission.
                              </p>
                            </div>
                          </div>
                          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-orange/40 bg-paper px-4 py-5 text-center transition hover:border-orange hover:bg-orange/5">
                            <FileText className="mb-2 size-6 text-orange-deep" />
                            <span className="text-sm font-semibold text-ink">{gateEvidence ? "Replace evidence file" : "Choose one evidence file"}</span>
                            <span className="mt-1 text-xs text-ink-soft">JPG, PNG, WEBP or PDF · Maximum 10 MB</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp,application/pdf"
                              disabled={submitting}
                              className="sr-only"
                              onChange={(event) => {
                                const file = event.target.files?.[0] ?? null;
                                if (file) {
                                  const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type);
                                  if (!allowed) {
                                    toast.error(`${file.name}: unsupported file type.`);
                                    event.target.value = "";
                                    return;
                                  }
                                  if (file.size > 10 * 1024 * 1024) {
                                    toast.error(`${file.name}: file exceeds 10 MB.`);
                                    event.target.value = "";
                                    return;
                                  }
                                  setGateEvidence(file);
                                }
                                event.target.value = "";
                              }}
                            />
                          </label>
                          {gateEvidence && (
                            <div className="flex items-center gap-3 rounded-lg border border-line bg-paper px-3 py-2">
                              <FileText className="size-4 shrink-0 text-orange-deep" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-medium text-ink">{gateEvidence.name}</p>
                                <p className="text-[10px] text-ink-soft">{(gateEvidence.size / 1024 / 1024).toFixed(2)} MB</p>
                              </div>
                              <Button unstyled
                                type="button"
                                disabled={submitting}
                                onClick={() => setGateEvidence(null)}
                                className="rounded-md p-2 text-ink-soft transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                                aria-label={`Remove ${gateEvidence.name}`}
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            </div>
                          )}

                          <p className="text-[10px] leading-4 text-ink-soft">
                            Evidence is attached to this Gate-In movement and should also be linked to its shipment and containers by the server.
                          </p>
                        </div>
                      )}

                      {(decision === "REFER" || decision === "REJECT") && (
                        <label className="block">
                          <span className="text-xs font-semibold text-ink">{decision === "REFER" ? "Reason for referral" : "Reason for rejection"}</span>
                          <textarea value={decisionReason} onChange={(e) => setDecisionReason(e.target.value)} minLength={5} maxLength={1000} required placeholder="Explain the issue for the audit record..." className="mt-2 min-h-24 w-full rounded-md border border-line bg-sand px-3 py-2 text-sm text-ink outline-none focus:ring-2 focus:ring-orange/30" />
                        </label>
                      )}

                      {decision === "ADMIT" && active.readiness !== "Ready" && active.readiness !== "Active" && (
                        <div className="space-y-3 rounded-xl border border-orange/30 bg-orange/5 p-4">
                          <div className="flex items-start gap-2">
                            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-orange-deep" />
                            <div>
                              <p className="text-sm font-semibold text-ink">Override review required</p>
                              <p className="mt-1 text-xs leading-5 text-ink-soft">Provide a clear reason for this exception.</p>
                            </div>
                          </div>
                          <label className="block">
                            <span className="text-xs font-semibold text-ink">Override reason</span>
                            <textarea value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} minLength={5} maxLength={1000} className="mt-2 min-h-20 w-full rounded-md border border-line bg-paper px-3 py-2 text-sm text-ink outline-none focus:ring-2 focus:ring-orange/30" placeholder="Explain the exceptional circumstances..." />
                          </label>
                        </div>
                      )}

                      {decision === "ADMIT" && (active.readiness === "Ready" || active.readiness === "Active") && !checksPassed && (
                        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                          One or more required verification checks have not passed.
                        </div>
                      )}

                      <Button className={cn("h-11 w-full text-white", decision === "REJECT" ? "bg-coral hover:bg-coral/90" : decision === "REFER" ? "bg-orange hover:bg-orange-deep" : "bg-teal-deep hover:bg-teal-deep/90")} disabled={!decision || !selectedGateLaneId || submitting || lanesLoading || (decision === "REFER" && decisionReason.trim().length < 5) || (decision === "REJECT" && decisionReason.trim().length < 5) || (decision === "ADMIT" && active.readiness !== "Ready" && active.readiness !== "Active" && overrideReason.trim().length < 5)} onClick={() => void submitDecision()}>
                        {submitting ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : <ArrowRight className="mr-2 size-4" />}
                        {submitting ? "Recording decision..." : decision ? `Confirm ${decision}` : "Select a decision"}
                      </Button>
                    </>
                  )}
                  <Button variant="outline" className="w-full border-line bg-paper text-ink" disabled={submitting} onClick={clearActive}>Cancel review</Button>
                </div>
              </div>
            </motion.section>
          ) : (
            <motion.section key="queue" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }} className="overflow-hidden rounded-2xl bg-paper shadow-sm ring-1 ring-line">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
                <div>
                  <h3 className="font-semibold text-ink">{isGateIn ? "Inbound queue" : "Outbound queue"}</h3>
                  <p className="mt-1 text-xs text-ink-soft">{filteredQueue.length} matching records</p>
                </div>
                <select value={filter} onChange={(e) => setFilter(e.target.value)} className="h-9 rounded-md border border-line bg-sand px-3 text-sm text-ink">
                  <option value="ALL">All pass statuses</option>
                  <option value="Active">Active</option>
                  <option value="Redeemed">Redeemed</option>
                  <option value="Used">Used</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Referred">Referred</option>
                  <option value="Revoked">Revoked</option>
                  <option value="Expired">Expired</option>
                </select>
              </div>

              <div className="border-b border-line p-4">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" />
                  <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter loaded queue by plate, driver, pass or container..." className="border-line bg-sand pl-9 text-sm text-ink" />
                </div>
              </div>

              {loading ? (
                <div className="p-12 text-center text-ink-soft">
                  <LoaderCircle className="mx-auto mb-3 size-6 animate-spin" />
                  Loading live queue...
                </div>
              ) : loadError ? (
                <div className="p-10 text-center">
                  <AlertTriangle className="mx-auto mb-3 size-7 text-red-500" />
                  <p className="font-semibold text-ink">Could not load the gate queue</p>
                  <p className="mt-2 text-sm text-ink-soft">{loadError}</p>
                  <Button variant="outline" disabled={retrying} onClick={() => void loadQueue(true)} className="mt-4 border-line bg-paper text-ink">
                    {retrying ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : <RefreshCw className="mr-2 size-4" />}
                    Try Again
                  </Button>
                </div>
              ) : filteredQueue.length === 0 ? (
                <div className="p-12 text-center">
                  <Truck className="mx-auto size-7 text-ink-soft" />
                  <p className="mt-3 font-semibold text-ink">No matching movements</p>
                  <p className="mt-1 text-sm text-ink-soft">Try another filter or verify a pass using the search above.</p>
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {filteredQueue.map((truck) => (
                    <motion.li key={truck.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} whileHover={{ backgroundColor: "rgba(245, 158, 11, 0.045)" }} className="flex flex-wrap items-center gap-4 p-4 transition-colors sm:px-5">
                      <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-orange/10 text-orange-deep">
                        <Truck className="size-5" />
                      </div>
                      <div className="min-w-[200px] flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-mono text-sm font-semibold text-ink">{truck.plate || "Plate unavailable"}</p>
                          <StatusBadge label={truck.statusLabel} tone={statusTone(truck.statusLabel)} />
                        </div>
                        <p className="mt-1 text-xs text-ink-soft">{truck.driverName || "Driver unavailable"}{truck.organizationName ? ` · ${truck.organizationName}` : ""}</p>
                        <p className="mt-1 font-mono text-[10px] text-ink-soft">{truck.passCode || truck.appointmentRef || "No reference"}{truck.slotTime ? ` · ${truck.slotTime}` : ""}</p>
                      </div>
                      <div className="min-w-[170px]">
                        <p className="text-xs text-ink-soft">Containers ({truck.containerNos.length})</p>
                        <p className="mt-1 font-mono text-xs text-ink">
                          {truck.containerNos.slice(0, 2).join(", ") || "—"}
                          {truck.containerNos.length > 2 ? ` +${truck.containerNos.length - 2} more` : ""}
                        </p>
                      </div>
                      <Button variant="outline" disabled={!truck.id} className="ml-auto border-line bg-paper text-ink" onClick={() => { setActive(truck); setDecision(null); setDecisionReason(""); setOverrideReason(""); }}>
                        Review
                        <ArrowRight className="ml-2 size-4" />
                      </Button>
                    </motion.li>
                  ))}
                </ul>
              )}
            </motion.section>
          )}
        </AnimatePresence>
      </motion.div>
    </AppShell>
  );
}

function Detail({ label, value, mono = false }: { label: string; value?: string | number | null | undefined; mono?: boolean }) {
  return (
    <div>
      <p className="text-[10px] font-medium uppercase tracking-wider text-ink-soft">{label}</p>
      <p className={cn("mt-1 break-words text-[13px] font-medium text-ink", mono && "font-mono")}>{value || "—"}</p>
    </div>
  );
}

function DocumentLink({ label, path }: { label: string; path: string }) {
  return (
    <div className="rounded-lg border border-line bg-sand/40 p-3">
      <p className="text-[10px] font-medium uppercase tracking-wider text-ink-soft">{label}</p>
      {path ? (
        <a
          href={resolveSrc(path)}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-orange-deep transition hover:underline"
        >
          <FileText className="size-4 shrink-0" />
          View document
          <ArrowRight className="size-3.5" />
        </a>
      ) : (
        <p className="mt-2 text-xs text-ink-soft">Not uploaded</p>
      )}
    </div>
  );
}

function DecisionButton({ label, detail, icon: Icon, tone, active, onClick }: { label: string; detail: string; icon: LucideIcon; tone: "success" | "warning" | "critical"; active: boolean; onClick: () => void; }) {
  const classes = {
    success: active ? "border-teal bg-teal/10 ring-1 ring-teal/30" : "border-line bg-sand hover:bg-sand-2",
    warning: active ? "border-orange bg-orange/10 ring-1 ring-orange/30" : "border-line bg-sand hover:bg-sand-2",
    critical: active ? "border-coral bg-coral/10 ring-1 ring-coral/30" : "border-line bg-sand hover:bg-sand-2",
  };
  const iconClasses = { success: "text-teal-deep", warning: "text-orange-deep", critical: "text-coral" };

  return (
    <Button unstyled type="button" onClick={onClick} className={cn("flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors", classes[tone])}>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-md bg-paper ring-1 ring-line", iconClasses[tone])}>
        <Icon className="size-4" />
      </span>
      <span>
        <span className="block font-mono text-xs font-semibold text-ink">{label}</span>
        <span className="mt-1 block text-xs leading-5 text-ink-soft">{detail}</span>
      </span>
    </Button>
  );
}

function GateStat({ label, value, detail, icon: Icon, tone }: { label: string; value: string; detail: string; icon: LucideIcon; tone: "info" | "success" | "warning" | "critical"; }) {
  const colors = { info: "text-ink-soft", success: "text-teal-deep", warning: "text-orange-deep", critical: "text-coral" };
  return (
    <motion.div variants={{ hidden: { opacity: 0, y: 10 }, show: { opacity: 1, y: 0 } }} transition={{ duration: 0.3 }} whileHover={{ y: -3, boxShadow: "0 12px 28px rgba(15, 23, 42, 0.06)" }} className="rounded-2xl bg-paper p-4 shadow-sm ring-1 ring-line/80">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-soft">{label}</span>
        <Icon className={cn("size-4", colors[tone])} />
      </div>
      <p className="mt-2 font-display text-2xl font-bold text-ink">{value}</p>
      <p className="mt-1 text-[11px] text-ink-soft">{detail}</p>
    </motion.div>
  );
}