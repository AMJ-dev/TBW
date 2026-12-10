import { lazy, Suspense, useContext, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Seo } from "@/components/seo";
import Preloader from "@/components/preloader";
import UserContext from "@/lib/userContext";
import { http, type Resp } from "@/lib/httpClient";

const MaintenancePage = lazy(() => import("@/pages/errors/maintenance"));

export default function RootLayout() {
	const { auth, my_details } = useContext(UserContext);
	const location = useLocation();
	const [maintenanceReady, setMaintenanceReady] = useState(false);
	const [maintenanceActive, setMaintenanceActive] = useState(false);
	const [allowStaffAccess, setAllowStaffAccess] = useState(true);

	useEffect(() => {
		let mounted = true;
		const loadMaintenanceState = async () => {
			try {
				const response = await http.get("/public/maintenance/schedule/");
				const result = response.data as Resp;
				const payload = (result.code ?? {}) as Record<string, unknown>;
				if (!mounted || result.error) return;
				setMaintenanceActive(Boolean(payload["maintenance_active"]));
				setAllowStaffAccess(Boolean(payload["allow_staff_access"] ?? true));
			} catch {
				if (mounted) {
					setMaintenanceActive(false);
					setAllowStaffAccess(true);
				}
			} finally {
				if (mounted) setMaintenanceReady(true);
			}
		};
		void loadMaintenanceState();
		const interval = window.setInterval(() => void loadMaintenanceState(), 60_000);
		return () => {
			mounted = false;
			window.clearInterval(interval);
		};
	}, []);

	if (!maintenanceReady) return <Preloader />;
	const isMaintenancePage = location.pathname === "/maintenance";
	const isSystemUser = auth && my_details?.account_type === "system";
	const staffBypass = isSystemUser && allowStaffAccess;
	const adminRecovery = isSystemUser && Boolean(my_details?.is_system_admin);
	if (maintenanceActive && !isMaintenancePage && !staffBypass && !adminRecovery) {
		return <><Seo /><Suspense fallback={<Preloader />}><MaintenancePage /></Suspense></>;
	}

	return (
		<>
			<Seo />
			<Outlet />
		</>
	);
};
