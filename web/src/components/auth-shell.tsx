import { useEffect, useState, useContext, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Link } from "@/components/router-link";
import { toast } from "sonner";
import {
    Activity, AlertTriangle, ArrowLeft, ArrowRight, BarChart3, Bell, Boxes,
    ChevronRight, Check, ClipboardCheck, Clock3, Command,
    FileCheck2, FileText, FileSpreadsheet, Grid2X2,
    HelpCircle, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, ClockAlert, ArrowLeftRight, MessageSquare,
    PackageCheck, Package, QrCode, Search, Settings, ShieldCheck,
    Truck, User, UsersRound, Warehouse, X, Container,
    CarFront, CreditCard, ReceiptText, UserRoundCheck, Users, BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import UserContext from "@/lib/userContext";
import { accessPageForPath } from "@/lib/accessCatalog";
import { resolveSrc } from "@/lib/functions";
import { client_url } from "@/lib/constants";
import { http, type Resp } from "@/lib/httpClient";

type ActivityRecord = {
    id: string;
    category: string;
    action: string;
    entity_type: string | null;
    entity_reference: string | null;
    description: string | null;
    severity: string;
    created_at: string;
};

export function TrinuMark({ compact = false }: { compact?: boolean }) {
    return (
        <div className="flex items-center gap-3">
            {!compact && (
                <div className="leading-tight">
                    <img src="/logo.png" alt="TRÏNŪ Bonded Terminal" className="h-18 w-18" />
                </div>
            )}
        </div>
    );
}

const toneClasses: Record<string, string> = {
    success: "bg-teal/10 text-teal-deep ring-teal/25",
    info: "bg-sky/10 text-sky-deep ring-sky/25",
    warning: "bg-orange/10 text-orange-deep ring-orange/25",
    critical: "bg-coral/10 text-coral ring-coral/25",
    neutral: "bg-ink/5 text-ink-soft ring-line",
};

export function StatusBadge({ label, tone = "neutral" }: { label: string; tone?: string | undefined }) {
    return (
        <span className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.08em] ring-1",
            toneClasses[tone] ?? toneClasses["neutral"]
        )}>
            <span className="size-1.5 rounded-full bg-current" />
            {label}
        </span>
    );
}

export function statusTone(status: string) {
    if (/held|overdue|referred|reject|critical|error/i.test(status)) return "critical";
    if (/stored|paid|verified|complete|authorised|admitted|received|success/i.test(status)) return "success";
    if (/documentation|review|loading|expected|issued|warning/i.test(status)) return "warning";
    return "info";
}

export function Metric({
    label,
    value,
    detail,
    subtext,
    tone = "neutral",
    icon: Icon = Activity,
}: {
    label: string;
    value: string;
    detail?: string;
    subtext?: string;
    tone?: string;
    icon?: typeof Activity;
}) {
    const info = detail ?? subtext;

    return (
        <div className="rounded-xl bg-paper p-4 ring-1 ring-line transition-transform hover:-translate-y-0.5">
            <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                    {label}
                </span>

                <Icon className={cn(
                    "size-4",
                    tone === "critical" ? "text-coral" :
                    tone === "warning" ? "text-orange" :
                    tone === "success" ? "text-teal" : "text-ink-soft"
                )} />
            </div>

            <div className="mt-2 font-display text-2xl font-bold tracking-tight text-ink">
                {value}
            </div>

            {info && (
                <div className={cn(
                    "mt-1 text-[11px]",
                    tone === "critical" ? "text-coral" :
                    tone === "warning" ? "text-orange-deep" : "text-ink-soft"
                )}>
                    {info}
                </div>
            )}
        </div>
    );
}

export function Avatar({
    pics,
    fullName,
    size = 32,
    className,
}: {
    pics?: string | null | undefined;
    fullName?: string | undefined;
    size?: number | undefined;
    className?: string | undefined;
}) {
    const trimmed = (pics ?? "").trim();

    const isPlaceholder =
        !trimmed ||
        trimmed.toLowerCase() === "avatar.png" ||
        trimmed.toLowerCase().endsWith("/avatar.png");

    const initials = (() => {
        const parts = fullName?.trim().split(/\s+/).filter(Boolean) || [];

        if (parts.length >= 2) {
            return ((parts[0]?.charAt(0) ?? "") + (parts[1]?.charAt(0) ?? "")).toUpperCase();
        }

        return (parts[0]?.slice(0, 2) ?? "").toUpperCase();
    })();

    if (!isPlaceholder) {
        return (
            <img
                src={resolveSrc(trimmed)}
                alt={fullName ?? "Profile"}
                className={cn("shrink-0 rounded-full object-cover", className)}
                style={{ width: size, height: size }}
            />
        );
    }

    return (
        <div
            className={cn(
                "grid shrink-0 place-items-center rounded-full bg-ink font-display font-semibold text-sand",
                className
            )}
            style={{ width: size, height: size, fontSize: size * 0.36 }}
        >
            {initials || "—"}
        </div>
    );
}

const systemMenu = [
    {
        title: "Administration",
        items: [
            { label: "Overview", to: "/admin", icon: LayoutDashboard, exact: true },
            { label: "Organisations", to: "/admin/organisations", icon: Boxes },
            { label: "Users", to: "/admin/users", icon: UsersRound },
            { label: "Public Enquiries", to: "/admin/enquiries", icon: MessageSquare },
            { label: "Access Control", to: "/admin/access-control", icon: ShieldCheck },
            { label: "Configuration", to: "/admin/configuration", icon: Settings },
            { label: "Audit Log", to: "/admin/audit", icon: Activity },
        ],
    },
    {
        title: "Operations",
        items: [
            { label: "Dashboard", to: "/operations/dashboard", icon: LayoutDashboard },
            // { label: "Quotes", to: "/operations/quotes", icon: CircleDollarSign },
            { label: "Manifest Intake", to: "/operations/manifest", icon: FileSpreadsheet },
            { label: "Manifest Review", to: "/operations/manifests/review", icon: ClipboardCheck },
            { label: "Declaration Review", to: "/operations/shipments/review", icon: ClipboardCheck },
            { label: "Receiving", to: "/operations/receiving", icon: PackageCheck },
            { label: "Inventory", to: "/operations/inventory", icon: Boxes },
            { label: "Yard", to: "/operations/yard", icon: Grid2X2 },
            { label: "Warehouse", to: "/operations/warehouse", icon: Warehouse },
            { label: "Documentation", to: "/operations/documentation", icon: BookOpen },
            { label: "Examination", to: "/operations/examinations", icon: ClipboardCheck },
            { label: "Holds & Exceptions", to: "/operations/holds", icon: AlertTriangle },
            { label: "Overstay", to: "/operations/overstay", icon: ClockAlert },
        ],
    },
    {
        title: "Gate Management",
        items: [
            { label: "Dashboard", to: "/gate/dashboard", icon: LayoutDashboard },
            { label: "Appointments", to: "/gate/appointments", icon: Clock3 },
            { label: "Gate-in", to: "/gate/in", icon: Truck },
            { label: "Gate-out", to: "/gate/out", icon: Truck },
        ],
    },
    {
        title: "Finance",
        items: [
            { label: "Dashboard", to: "/finance/dashboard", icon: BarChart3 },
            { label: "Invoice Ledger", to: "/finance/invoices", icon: FileCheck2 },
            { label: "Payments & Receipts", to: "/finance/payments", icon: ReceiptText },
            { label: "Credit Management", to: "/finance/credit", icon: CreditCard },
            { label: "Credit Tiers", to: "/finance/credit-tiers", icon: ShieldCheck },
            { label: "Collections", to: "/finance/collections", icon: Clock3 },
            { label: "Approvals", to: "/finance/approvals", icon: Check },
            { label: "Tax Rules", to: "/finance/tax", icon: Settings },
            { label: "Reconciliation", to: "/finance/reconciliation", icon: ClipboardCheck },
        ],
    },
    {
        title: "Reports",
        items: [
            { label: "Operations Report", to: "/reports/operations", icon: Truck },
            { label: "Financial Report", to: "/reports/financial", icon: FileSpreadsheet },
            { label: "Compliance Report", to: "/reports/compliance", icon: ShieldCheck },
        ],
    },
];

const organisationMenu = [
    {
        title: "Overview",
        items: [
            { label: "Dashboard", to: "/portal/dashboard", icon: LayoutDashboard, exact: true },
        ],
    },
    {
        title: "Cargo Management",
        items: [
            { label: "My Shipments", to: "/portal/shipments", icon: Package },
            { label: "Direct Intake Requests", to: "/portal/direct-intake", icon: Container },
            { label: "Documents", to: "/portal/documents", icon: FileText },
        ],
    },
    {
        title: "Gate & Transport",
        items: [
            { label: "Appointments", to: "/portal/appointments", icon: Clock3 },
            { label: "Gate Passes", to: "/portal/passes", icon: QrCode },
            { label: "Vehicles", to: "/portal/vehicles", icon: CarFront },
            { label: "Drivers", to: "/portal/drivers", icon: Users },
            { label: "Driver Assignments", to: "/portal/drivers/assignments", icon: UserRoundCheck },
        ],
    },
    {
        title: "Financial Management",
        items: [
            { label: "Invoices", to: "/portal/invoices", icon: FileSpreadsheet },
            { label: "Payments", to: "/portal/payments", icon: CreditCard },
            { label: "Statement of Account", to: "/portal/statement", icon: ReceiptText },
            { label: "Credit Management", to: "/portal/credit", icon: ShieldCheck },
        ],
    },
    {
        title: "Organisation Management",
        items: [
            { label: "Portal Users", to: "/portal/users", icon: UsersRound },
            { label: "Access Control", to: "/portal/access-control", icon: ShieldCheck },
        ],
    },
];

function RejectedPanel() {
    return (
        <div className="space-y-3 px-2 py-6">
            <div className="flex items-center gap-2 rounded-md bg-coral/10 px-3 py-2 ring-1 ring-coral/25">
                <AlertTriangle className="size-4 shrink-0 text-coral" />
                <p className="font-display text-[13px] font-semibold text-coral">Account rejected</p>
            </div>

            <p className="text-[12px] leading-5 text-ink-soft">
                Your registration was not approved. This usually means the details submitted during onboarding could not be verified, or a required document was missing or expired.
            </p>

            <div className="rounded-md bg-sand-2 px-3 py-2.5 ring-1 ring-line">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-soft">
                    Next step
                </p>

                <p className="mt-1 text-[12px] text-ink">
                    Contact the terminal operations team to correct your details and request a review.
                </p>
            </div>

            <a
                href={`mailto:operations@${client_url}`}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-orange-deep hover:underline"
            >
                Contact operations <ArrowRight className="size-3.5" />
            </a>
        </div>
    );
}

function PendingPanel() {
    return (
        <div className="space-y-3 px-2 py-6">
            <div className="flex items-center gap-2 rounded-md bg-orange/10 px-3 py-2 ring-1 ring-orange/25">
                <Clock3 className="size-4 shrink-0 text-orange-deep" />
                <p className="font-display text-[13px] font-semibold text-orange-deep">
                    Approval in progress
                </p>
            </div>

            <p className="text-[12px] leading-5 text-ink-soft">
                Your account is being reviewed. Access to portal and operations modules will unlock once your organisation and documents are verified.
            </p>

            <div className="rounded-md bg-sand-2 px-3 py-2.5 ring-1 ring-line">
                <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-soft">
                    Need it faster?
                </p>

                <p className="mt-1 text-[12px] text-ink">
                    Email your onboarding documents to the operations desk so we can complete verification.
                </p>
            </div>

            <a
                href={`mailto:operations@${client_url}`}
                className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-orange-deep hover:underline"
            >
                Contact operations <ArrowRight className="size-3.5" />
            </a>
        </div>
    );
}

export function WorkspacePageHeader({
    eyebrow,
    title,
    detail,
    actions,
    meta,
}: {
    eyebrow: string;
    title: string;
    detail: string;
    actions?: ReactNode;
    meta?: ReactNode;
}) {
    return (
        <header className="relative isolate flex flex-col gap-5 overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-paper via-white to-sand p-5 shadow-[0_18px_50px_rgba(39,34,27,0.07)] sm:flex-row sm:items-end sm:justify-between sm:p-7">
            <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full border border-orange/10 bg-orange/[0.035]" />
            <div aria-hidden="true" className="pointer-events-none absolute -right-2 -top-10 size-44 rounded-full border border-orange/10" />
            <div className="relative min-w-0">
                <p className="inline-flex items-center gap-2 rounded-full border border-orange/15 bg-orange/[0.06] px-3 py-1 font-mono text-[9px] uppercase tracking-[0.18em] text-orange-deep">
                    <span className="size-1.5 rounded-full bg-orange" />
                    {eyebrow}
                </p>
                <h2 className="mt-3 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-soft">{detail}</p>
                {meta && <div className="mt-3 font-mono text-[10px] text-ink-soft">{meta}</div>}
            </div>
            {actions && <div className="relative flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
    );
}

export function AppShell({
    children,
    title,
    eyebrow,
}: {
    children: ReactNode;
    title: string;
    eyebrow?: string;
}) {
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const { my_details, hasPermission, hasAnyPermission } = useContext(UserContext);

    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [notificationsOpen, setNotificationsOpen] = useState(false);
    const [recentActivity, setRecentActivity] = useState<ActivityRecord[]>([]);
    const [activityLoading, setActivityLoading] = useState(false);
    const [activityError, setActivityError] = useState("");
    const [userMenuOpen, setUserMenuOpen] = useState(false);
    const [loggingOut, setLoggingOut] = useState(false);

    const normalisePath = (path: string) => {
        const normalised = path.replace(/\/+/g, "/").replace(/\/$/, "");
        return normalised || "/";
    };

    const isActive = (to: string, exact = false) => {
        const currentPath = normalisePath(pathname);
        const targetPath = normalisePath(to);

        return exact
            ? currentPath === targetPath
            : currentPath === targetPath ||
                currentPath.startsWith(`${targetPath}/`);
    };

    const handleLogout = async () => {
        if (loggingOut) return;

        setLoggingOut(true);

        try {
            sessionStorage.removeItem("jwt");
            sessionStorage.removeItem("remember");
            sessionStorage.removeItem("email");

            setUserMenuOpen(false);
            setMobileOpen(false);

            toast.success("Signed out.");
            navigate("/logout", { replace: true });
        } catch {
            toast.error("Could not complete sign-out. Try again.");
        } finally {
            setLoggingOut(false);
        }
    };

    const goToProfile = () => {
        setUserMenuOpen(false);
        setMobileOpen(false);
        navigate("/my-profile");
    };

    useEffect(() => {
        if (!userMenuOpen) return;

        const close = () => setUserMenuOpen(false);

        window.addEventListener("click", close);

        return () => window.removeEventListener("click", close);
    }, [userMenuOpen]);

    const activeMenuBase =
        my_details?.account_type === "organisation"
            ? organisationMenu
            : systemMenu;
	const administrator = Boolean(my_details?.is_system_admin || my_details?.is_organisation_admin);
	const canSeeRoute = (to: string) => {
		if (to.endsWith("/access-control")) {
			const pageKey = to.startsWith("/portal") ? "portal.access_control" : "admin.access_control";
			return administrator || hasPermission(`acl:${pageKey}:view`);
		}
		if (administrator) return true;
		const key = accessPageForPath(to, my_details?.access_pages);
		if (to === "/admin/configuration") {
			const configKeys = (my_details?.access_pages ?? []).map((page) => page.key).filter((pageKey) => pageKey.startsWith("admin.configuration."));
			return hasAnyPermission(configKeys.map((pageKey) => `acl:${pageKey}:view`));
		}
		return Boolean(key && hasPermission(`acl:${key}:view`));
	};
	const activeMenu = activeMenuBase.map((section) => ({
		...section,
		items: section.items.filter((item) => canSeeRoute(item.to)),
	})).filter((section) => section.items.length > 0);

    const availablePages = activeMenu.flatMap((section) =>
        section.items.map((item) => ({ ...item, section: section.title }))
    );
    const query = searchQuery.trim().toLowerCase();
    const matchingPages = availablePages.filter((item) =>
        !query || `${item.label} ${item.section} ${item.to}`.toLowerCase().includes(query)
    );
    const homePath = my_details?.account_type === "organisation"
        ? "/portal/dashboard"
        : "/operations/dashboard";
    const canViewRecentActivity = my_details?.account_type === "organisation" || my_details?.account_type === "system";
	const currentPageKey = accessPageForPath(pathname, my_details?.access_pages);
	const dashboardPage = pathname === "/admin" || ["/operations", "/operations/dashboard", "/gate", "/gate/dashboard", "/finance", "/finance/dashboard", "/portal", "/portal/dashboard"].includes(pathname) || Boolean(currentPageKey?.endsWith(".dashboard"));
	const canGoBack = !dashboardPage && typeof window !== "undefined" && Number(window.history.state?.idx ?? 0) > 0;

    useEffect(() => {
        const handleShortcut = (event: KeyboardEvent) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
                event.preventDefault();
                setSearchOpen(true);
            } else if (event.key === "Escape") {
                setSearchOpen(false);
                setNotificationsOpen(false);
            }
        };

        window.addEventListener("keydown", handleShortcut);
        return () => window.removeEventListener("keydown", handleShortcut);
    }, []);

    useEffect(() => {
        if (!notificationsOpen) return;

        let mounted = true;
        setActivityLoading(true);
        setActivityError("");

        const loadRecentActivity = async () => {
            try {
                const response = await http.get("/activity/recent/");
                const result = response.data as Resp;
                const rows = result.code as ActivityRecord[] | null;
                if (result.error || !Array.isArray(rows)) {
                    throw new Error(typeof result.message === "string" ? result.message : "Could not load recent activity.");
                }
                if (mounted) setRecentActivity(rows);
            } catch (error) {
                const responseData = (error as { response?: { data?: Resp } })?.response?.data;
                const message = typeof responseData?.message === "string"
                    ? responseData.message
                    : error instanceof Error
                        ? error.message
                        : "Could not load recent activity.";
                if (mounted) {
                    setActivityError(message);
                    setRecentActivity([]);
                }
            } finally {
                if (mounted) setActivityLoading(false);
            }
        };

        void loadRecentActivity();
        return () => { mounted = false; };
    }, [notificationsOpen]);

    return (
        <div className="min-h-screen bg-sand font-sans text-ink">
            <div className="relative flex min-h-screen">
                {mobileOpen && (
                    <button
                        className="fixed inset-0 z-40 bg-ink/20 lg:hidden"
                        onClick={() => setMobileOpen(false)}
                        aria-label="Close navigation"
                    />
                )}

                <aside className={cn(
                    "fixed inset-y-0 left-0 z-50 flex w-[248px] shrink-0 flex-col border-r border-line bg-paper/95 shadow-2xl backdrop-blur transition-[transform,width] duration-200 lg:sticky lg:top-0 lg:z-20 lg:h-screen lg:shadow-none",
                    collapsed ? "lg:w-[76px]" : "",
                    mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
                )}>
                    <div className={cn(
                        "flex items-center justify-between px-5 pb-5 pt-6",
                        collapsed ? "lg:justify-center lg:px-3" : ""
                    )}>
                        <Link to={homePath} onClick={() => setMobileOpen(false)} aria-label="Go to dashboard">
                            <TrinuMark compact={collapsed} />
                        </Link>

                        <Button
                            variant="ghost"
                            size="icon"
                            className="min-h-10 min-w-10 text-ink-soft lg:hidden"
                            onClick={() => setMobileOpen(false)}
                            aria-label="Close navigation"
                        >
                            <X />
                        </Button>
                    </div>

                    {!collapsed && (
                        <div className="mx-4 mb-4 rounded-lg bg-sand-2 px-3 py-2.5 ring-1 ring-line">
                            <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-ink-soft">
                                Sector
                            </p>

                            <p className="mt-0.5 font-display text-[13px] font-semibold text-ink">
                                Abuja · Flagship Facility
                            </p>
                        </div>
                    )}

                    <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
                        {my_details?.account_status === "active" ? (
                            activeMenu.map((section) => (
                                <div key={section.title}>
                                    <p className={cn(
                                        "px-2 pb-2 font-mono text-[9px] uppercase tracking-[0.2em] text-ink-soft/70",
                                        collapsed ? "lg:hidden" : ""
                                    )}>
                                        {section.title}
                                    </p>

                                    <div className="space-y-1">
                                        {section.items.map((item) => {
                                            const { label, to, icon: Icon } = item;

                                            const exact =
                                                "exact" in item && item.exact === true;

                                            const active =
                                                isActive(to, exact) &&
                                                !section.items.some((other) => {
                                                    if (other.to === to) return false;

                                                    const otherExact =
                                                        "exact" in other && other.exact === true;

                                                    return (
                                                        isActive(other.to, otherExact) &&
                                                        normalisePath(other.to).startsWith(
                                                            `${normalisePath(to)}/`
                                                        )
                                                    );
                                                });

                                            return (
                                                <Link
                                                    key={to}
                                                    to={to}
                                                    onClick={() => setMobileOpen(false)}
                                                    className={cn(
                                                        "group flex items-center gap-2.5 rounded-md px-2.5 py-2.5 text-[12px] transition-colors",
                                                        active
                                                            ? "bg-ink text-sand shadow-sm"
                                                            : "text-ink-soft hover:bg-sand-2 hover:text-ink",
                                                        collapsed ? "lg:justify-center lg:px-0" : ""
                                                    )}
                                                    title={collapsed ? label : undefined}
                                                >
                                                    <Icon className="size-4 shrink-0" />

                                                    <span className={collapsed ? "lg:hidden" : ""}>
                                                        {label}
                                                    </span>
                                                </Link>
                                            );
                                        })}
                                    </div>
                                </div>
                            ))
                        ) : my_details?.account_type === "organisation" &&
                            my_details?.organisation_status === "rejected" ? (
                            <RejectedPanel />
                        ) : (
                            <PendingPanel />
                        )}
                    </nav>

                    <div className="relative border-t border-line p-4">
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setUserMenuOpen((v) => !v);
                            }}
                            aria-haspopup="menu"
                            aria-expanded={userMenuOpen}
                            className={cn(
                                "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-sand-2",
                                collapsed ? "lg:justify-center lg:px-0" : ""
                            )}
                        >
                            <Avatar
                                pics={my_details?.pics}
                                fullName={my_details?.full_name}
                                size={32}
                            />

                            <div className={cn(
                                "min-w-0 leading-tight",
                                collapsed ? "lg:hidden" : ""
                            )}>
                                <p className="truncate text-[12px] font-semibold text-ink">
                                    {my_details?.full_name ?? "Unknown user"}
                                </p>

                                <p className="truncate font-mono text-[9px] uppercase tracking-[0.14em] text-ink-soft">
                                    {my_details?.account_label ?? (my_details?.is_system_admin ? "Trinu Administrator" : my_details?.is_organisation_admin ? "Organisation Administrator" : my_details?.access_group_name ?? (my_details?.account_type === "system" ? "Terminal Staff" : "Organisation User"))}
                                </p>
                            </div>

                            {!collapsed && (
                                <ChevronRight className={cn(
                                    "ml-auto size-3.5 shrink-0 text-ink-soft transition-transform",
                                    userMenuOpen && "rotate-90"
                                )} />
                            )}
                        </button>

                        {userMenuOpen && (
                            <div
                                role="menu"
                                onClick={(e) => e.stopPropagation()}
                                className={cn(
                                    "absolute bottom-[calc(100%-8px)] z-40 w-[220px] overflow-hidden rounded-lg bg-paper shadow-2xl ring-1 ring-line",
                                    collapsed ? "left-[72px] lg:left-[68px]" : "left-4"
                                )}
                            >
                                <div className="border-b border-line px-3 py-2.5">
                                    <p className="truncate text-[12px] font-semibold text-ink">
                                        {my_details?.full_name ?? "Unknown user"}
                                    </p>

                                    <p className="truncate font-mono text-[10px] text-ink-soft">
                                        {my_details?.email ?? ""}
                                    </p>
                                </div>

                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={goToProfile}
                                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[12px] text-ink-soft transition-colors hover:bg-sand-2 hover:text-ink"
                                >
                                    <User className="size-3.5" />
                                    View profile
                                </button>

                                <Link
                                    to="/change-password"
                                    onClick={() => setUserMenuOpen(false)}
                                    className="flex items-center gap-2 px-3 py-2.5 text-[12px] text-ink-soft transition-colors hover:bg-sand-2 hover:text-ink"
                                >
                                    <Settings className="size-3.5" />
                                    Change password
                                </Link>

                                <Link
                                    to="/session-management"
                                    onClick={() => setUserMenuOpen(false)}
                                    className="flex items-center gap-2 px-3 py-2.5 text-[12px] text-ink-soft transition-colors hover:bg-sand-2 hover:text-ink"
                                >
                                    <ShieldCheck className="size-3.5" />
                                    Account security
                                </Link>

                                <Link
                                    to="/faq"
                                    onClick={() => setUserMenuOpen(false)}
                                    className="flex items-center gap-2 px-3 py-2.5 text-[12px] text-ink-soft transition-colors hover:bg-sand-2 hover:text-ink"
                                >
                                    <HelpCircle className="size-3.5" />
                                    Help & FAQs
                                </Link>

                                <button
                                    type="button"
                                    role="menuitem"
                                    onClick={handleLogout}
                                    disabled={loggingOut}
                                    className="flex w-full items-center gap-2 border-t border-line px-3 py-2.5 text-left text-[12px] font-semibold text-carmine transition-colors hover:bg-carmine/10 disabled:opacity-60"
                                >
                                    <LogOut className="size-3.5" />
                                    {loggingOut ? "Signing out…" : "Sign out"}
                                </button>
                            </div>
                        )}
                    </div>
                </aside>

                <div className="min-w-0 flex-1">
                    <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-sand/85 px-4 py-3 backdrop-blur-md sm:px-6">
                        <Button
                            variant="ghost"
                            size="icon"
                            className="min-h-10 min-w-10 lg:hidden"
                            onClick={() => setMobileOpen(true)}
                            aria-label="Open navigation"
                        >
                            <Menu />
                        </Button>

                        <Button
                            variant="ghost"
                            size="icon"
                            className="hidden min-h-10 min-w-10 text-ink-soft lg:inline-flex"
                            onClick={() => setCollapsed((value) => !value)}
                            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
                            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                        >
                            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
                        </Button>

                        <div className="flex min-w-0 items-center gap-2">
							{canGoBack && <Button type="button" variant="outline" size="sm" className="shrink-0 gap-1.5 border-line bg-paper px-2.5 text-xs font-semibold text-ink" onClick={() => window.history.back()} aria-label="Back to previous page" title="Back to previous page"><ArrowLeft className="size-3.5" /><span>Back</span></Button>}
                            <h1 className="truncate font-display text-lg font-bold tracking-tight text-ink">
                                {title}
                            </h1>

                            {eyebrow && (
                                <span className="hidden font-mono text-[10px] uppercase tracking-[0.18em] text-ink-soft sm:inline">
                                    {eyebrow}
                                </span>
                            )}
                        </div>

                        <div className="ml-auto flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                className="border-line bg-paper text-ink-soft"
                                onClick={() => setSearchOpen(true)}
                                aria-haspopup="dialog"
                                aria-expanded={searchOpen}
                            >
                                <Search className="size-4" />
                                <span className="hidden md:inline">Search pages</span>
                                <span className="hidden rounded bg-sand-2 px-1.5 py-0.5 font-mono text-[9px] lg:inline">
                                    Ctrl/⌘ K
                                </span>
                            </Button>

                            {canViewRecentActivity && (
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="relative min-h-10 min-w-10 text-ink-soft"
                                    aria-label="Recent account activity"
                                    aria-controls="recent-account-activity"
                                    onClick={() => setNotificationsOpen((value) => !value)}
                                    aria-expanded={notificationsOpen}
                                >
                                    <Bell />
                                </Button>
                            )}

                            <Button
                                variant="ghost"
                                size="icon"
                                className="hidden min-h-10 min-w-10 text-ink-soft sm:inline-flex"
                                onClick={() => navigate("/faq")}
                                title="Open help and FAQs"
                                aria-label="Help"
                            >
                                <HelpCircle />
                            </Button>

                            <button
                                type="button"
                                onClick={goToProfile}
                                title="View profile"
                                aria-label="View profile"
                                className="ml-1 rounded-full ring-2 ring-transparent transition-all hover:ring-orange/40"
                            >
                                <Avatar
                                    pics={my_details?.pics}
                                    fullName={my_details?.full_name}
                                    size={36}
                                />
                            </button>

                            <Button
                                variant="ghost"
                                size="icon"
                                className="min-h-10 min-w-10 text-ink-soft hover:text-carmine"
                                onClick={handleLogout}
                                disabled={loggingOut}
                                title="Sign out"
                                aria-label="Sign out"
                            >
                                <LogOut />
                            </Button>
                        </div>
                    </header>

                    {notificationsOpen && (
                        <div id="recent-account-activity" className="fixed right-4 top-[68px] z-50 w-[min(420px,calc(100vw-2rem))] overflow-hidden rounded-xl bg-paper shadow-2xl ring-1 ring-line sm:right-6">
                            <div className="flex items-center justify-between border-b border-line px-4 py-3">
                                <div>
                                    <p className="font-display text-sm font-bold text-ink">
                                        Recent activity
                                    </p>

                                    <p className="mt-0.5 text-[11px] text-ink-soft">
                                        From the activity log
                                    </p>
                                </div>

                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="min-h-9 min-w-9"
                                    onClick={() => setNotificationsOpen(false)}
                                    aria-label="Close recent activity"
                                >
                                    <X className="size-4" />
                                </Button>
                            </div>

                            <div className="max-h-[60vh] overflow-y-auto px-4">
                                {activityLoading ? (
                                    <p className="py-8 text-center text-sm text-ink-soft">Loading recent activity…</p>
                                ) : activityError ? (
                                    <p role="alert" className="py-8 text-center text-sm text-coral">{activityError}</p>
                                ) : recentActivity.length === 0 ? (
                                    <p className="py-8 text-center text-sm text-ink-soft">No recent activity has been recorded for this account.</p>
                                ) : recentActivity.map((item) => (
                                    <article
                                        key={item.id}
                                        className="border-b border-line py-3 last:border-0"
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <p className="text-sm font-semibold text-ink">
                                                {item.description || `${item.category} · ${item.action.replaceAll("_", " ")}`}
                                            </p>
                                            <StatusBadge label={item.severity} tone={statusTone(item.severity)} />
                                        </div>
                                        <p className="mt-1 text-[12px] leading-5 text-ink-soft">
                                            {[item.entity_type, item.entity_reference].filter(Boolean).join(" · ") || item.action.replaceAll("_", " ")}
                                        </p>
                                        <time className="mt-1 block font-mono text-[9px] text-ink-soft">
                                            {new Date(item.created_at.replace(" ", "T")).toLocaleString()}
                                        </time>
                                    </article>
                                ))}
                            </div>
                        </div>
                    )}

                    <main data-page-content className="space-y-5 p-4 sm:p-6">
                        {children}
                    </main>
                </div>
            </div>

            {searchOpen && (
                <div
                    className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/25 px-4 pt-[12vh]"
                    onMouseDown={(event) => {
                        if (event.currentTarget === event.target) setSearchOpen(false);
                    }}
                >
                    <div id="global-page-search" role="dialog" aria-modal="true" aria-label="Search pages" className="w-full max-w-xl overflow-hidden rounded-xl bg-paper shadow-2xl ring-1 ring-line">
                        <div className="flex items-center gap-3 border-b border-line px-4 py-4">
                            <Command className="size-5 text-orange" />

                            <Input
                                autoFocus
                                value={searchQuery}
                                onChange={(event) => setSearchQuery(event.target.value)}
                                placeholder="Search pages and sections..."
                                aria-label="Search available pages"
                                className="border-0 bg-transparent p-0 text-ink shadow-none focus-visible:ring-0"
                            />

                            <Button
                                variant="ghost"
                                size="icon"
                                className="min-h-10 min-w-10"
                                onClick={() => setSearchOpen(false)}
                                aria-label="Close search"
                            >
                                <X />
                            </Button>
                        </div>

                        <div className="p-3">
                            <p className="px-2 pb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                                {query ? "Matching pages" : "Available pages"}
                            </p>

                            {matchingPages.slice(0, 10).map((page) => {
                                const Icon = page.icon;
                                return (
                                <Link
                                    key={page.to}
                                    to={page.to}
                                    onClick={() => {
                                        setSearchOpen(false);
                                        setSearchQuery("");
                                    }}
                                    className="flex items-center justify-between rounded-md px-3 py-3 hover:bg-sand-2"
                                >
                                    <div className="flex items-center gap-3">
                                        <span className="grid size-9 place-items-center rounded-md bg-sand text-orange-deep"><Icon className="size-4" /></span>
                                        <span>
                                            <p className="text-sm font-semibold text-ink">{page.label}</p>
                                            <p className="text-[11px] text-ink-soft">{page.section}</p>
                                        </span>
                                    </div>

                                    <ArrowRight className="size-4 text-ink-soft" />
                                </Link>
                                );
                            })}

                            {matchingPages.length === 0 && (
                                <p className="px-3 py-6 text-center text-sm text-ink-soft">
                                    No pages match that search.
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
