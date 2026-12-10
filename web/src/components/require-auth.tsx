import { useContext } from 'react';
import UserContext from "@/lib/userContext";
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Preloader from '@/components/preloader';
import { accessPageForPath } from "@/lib/accessCatalog";

export default function RequireAuth() {
	const { auth, hydrated, my_details, hasPermission, hasAnyPermission } = useContext(UserContext);
	const location = useLocation();

	if (!hydrated) {
		return <Preloader />;
	}

	if (!auth) {
		return <Navigate to="/login" replace state={{ from: location }} />;
	}
	const isAdministrator = Boolean(my_details?.is_system_admin || my_details?.is_organisation_admin);
	const isAccessControlRoute = /^\/(?:admin|portal)\/access-control(?:\/|$)/.test(location.pathname);
	if (isAccessControlRoute && !isAdministrator) {
		const page = accessPageForPath(location.pathname, my_details?.access_pages);
		const path = location.pathname.replace(/\/+$/, "");
		const action = path.endsWith("/groups/new") ? "add" : /\/groups\/[^/]+\/edit$/.test(path) ? "edit" : "view";
		if (!page || !hasPermission(`acl:${page}:view`) || (action !== "view" && !hasPermission(`acl:${page}:${action}`))) return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />;
	}
	if (my_details?.access_control_enabled && !isAdministrator && !isAccessControlRoute) {
		const page = accessPageForPath(location.pathname, my_details.access_pages);
		const path = location.pathname.replace(/\/+$/, "");
		if (path === "/admin/configuration") {
			const configKeys = (my_details.access_pages ?? []).map((item) => item.key).filter((key) => key.startsWith("admin.configuration."));
			const canOpenConfiguration = hasAnyPermission(configKeys.map((key) => `acl:${key}:view`));
			if (!canOpenConfiguration) return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />;
		} else {
			const routeAction = path === "/operations/manifests/intake" ? "new_intake"
				: path === "/operations/receiving/new" ? "new_receiving"
				: /^\/(?:admin\/user\/add|portal\/users\/invite|portal\/shipment\/new|portal\/direct-intake|portal\/vehicle\/add|portal\/driver\/add|portal\/appointments\/book|portal\/credit\/apply|finance\/invoices\/new|finance\/payments\/new|finance\/credit-tiers\/new|operations\/examinations\/schedule)$/.test(path) ? "add"
				: /^\/admin\/users\/[^/]+$/.test(path) ? "manage"
				: /^\/(?:portal\/shipment\/edit\/[^/]+|portal\/vehicle\/edit\/[^/]+|portal\/driver\/edit\/[^/]+|finance\/credit-tiers\/[^/]+|operations\/holds\/[^/]+\/release)$/.test(path) ? "edit"
				: "view";
			if (!page || !hasPermission(`acl:${page}:view`) || (routeAction !== "view" && !hasPermission(`acl:${page}:${routeAction}`))) return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />;
		}
	}

	return <Outlet />;
};
