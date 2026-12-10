import { useContext } from 'react';
import UserContext from "@/lib/userContext";
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import Preloader from '@/components/preloader';
import { accessActionForPath, accessPageForPath } from "@/lib/accessCatalog";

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
		const action = accessActionForPath(location.pathname) ?? "view";
		if (!page || !hasPermission(`acl:${page}:view`) || (action !== "view" && !hasPermission(`acl:${page}:${action}`))) return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />;
	}
	if (!isAdministrator && !isAccessControlRoute) {
		const page = accessPageForPath(location.pathname, my_details?.access_pages);
		const path = location.pathname.replace(/\/+$/, "");
		if (path === "/admin/configuration") {
			const configKeys = (my_details?.access_pages ?? []).map((item) => item.key).filter((key) => key.startsWith("admin.configuration."));
			const canOpenConfiguration = hasAnyPermission(configKeys.map((key) => `acl:${key}:view`));
			if (!canOpenConfiguration) return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />;
		} else {
			const routeAction = accessActionForPath(path) ?? "view";
			if (!page || !hasPermission(`acl:${page}:view`) || (routeAction !== "view" && !hasPermission(`acl:${page}:${routeAction}`))) return <Navigate to="/unauthorized" replace state={{ from: location.pathname }} />;
		}
	}

	return <Outlet />;
};
