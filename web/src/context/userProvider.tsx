import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import UserContext, { type User, type LoginData } from "@/lib/userContext";
import { useLocation } from 'react-router-dom';
import { http, type Resp } from "@/lib/httpClient";

export default function UserProvider({ children }: PropsWithChildren) {
    const location = useLocation();
    const [hydrated, setHydrated] = useState(false);
    const [detailsReady, setDetailsReady] = useState(false);
    const [auth, setAuth] = useState(false);
    const [my_id, setMyID] = useState<string | null>(null);
    const [my_details, setMyDetails] = useState<User | null>(null);
    const [route, setRoute] = useState("/portal");
    const [permissions, setPermissions] = useState<string[]>([]);

    const fetchingProfile = useRef(false);

    const getStorage = useCallback(() => {
        const remember = localStorage.getItem("remember") === "1";
        return remember ? localStorage : sessionStorage;
    }, []);

    const clearStorage = useCallback(() => {
        const keys = [
            "remember",
            "user",
            // Remove stale role-based session keys from older app versions.
            "role",
            "route",
            "privileges",
            "permissions"
        ];

        keys.forEach(key => {
            localStorage.removeItem(key);
            sessionStorage.removeItem(key);
        });
    }, []);

    const logout = useCallback(() => {
        setAuth(false);
        setMyID(null);
        setMyDetails(null);
        setRoute("/portal");
        setPermissions([]);

        clearStorage();
    }, [clearStorage]);

    const updateProfile = useCallback((data: any) => {
        if (!data?.user) return false;
        
        const user: User = {
            id: data.user.id,
            email: data.user.email,
            pics: data.user.pics,
            phone: data.user.phone,
            full_name: data.user.full_name,
            account_type: data.user.account_type,
            account_status: data.user.account_status,
            organisation_status: data.organisation?.verification_status,
            is_organisation_admin: Boolean(data.user.is_organisation_admin),
            is_system_admin: Boolean(data.user.is_system_admin),
            access_group_id: data.user.access_group_id ?? null,
            access_group_name: data.user.access_group_name ?? null,
            account_label: data.user.account_label ?? (data.user.is_system_admin ? "Trinu Administrator" : data.user.is_organisation_admin ? "Organisation Administrator" : data.user.access_group_name ?? (data.user.account_type === "system" ? "Terminal Staff" : "Organisation User")),
            access_control_enabled: Boolean(data.user.access_control_enabled),
            access_pages: Array.isArray(data.user.access_pages) ? data.user.access_pages : []
        };

        const userRoute = data.route || "/portal";
        const userPermissions = Array.isArray(data.permissions) ? data.permissions : [];

        const storage = getStorage();

        storage.setItem("user", JSON.stringify(user));
        storage.setItem("route", userRoute);
        storage.setItem("permissions", JSON.stringify(userPermissions));

        setMyDetails(user);
        setMyID(user.id);
        setRoute(userRoute);
        setPermissions(userPermissions);
        setAuth(true);

        return true;
    }, [getStorage]);

    const fetchUser = useCallback(async () => {
        const excludedPaths = ['/unauthorized', '/account-suspended', '/401', '/403', '/404', '/429', '/500'];

        if (fetchingProfile.current || excludedPaths.includes(location.pathname)) return;

        const storage = getStorage();
        const storedUser = storage.getItem("user");

        if (!storedUser && !auth) {
            setDetailsReady(true);
            return;
        }

        fetchingProfile.current = true;

        try {
            const res = await http.get("get-profile/");
            const resp: Resp = res.data;

            if (resp.error === false && resp.data) {
                updateProfile(resp.data);
            }
            else console.log("error")
        } catch (error: any) {
            const status =
                error?.status ||
                error?.response?.status ||
                error?.response?.data?.status;
            console.log({status})
            if (status === 401 || status === 403 || status === 405) logout();
        } finally {
            fetchingProfile.current = false;
            setDetailsReady(true);
        }
    }, [getStorage, updateProfile, logout, auth]);

    useEffect(() => {
        const remember = localStorage.getItem("remember") === "1";
        const storage = remember ? localStorage : sessionStorage;

        const storedUser = storage.getItem("user");
        const storedRoute = storage.getItem("route");
        const storedPermissions = storage.getItem("permissions");

        if (storedUser) {
            try {
                const user = JSON.parse(storedUser) as User;
                const legacyAccountType = JSON.parse(storage.getItem("role") || "null") as { key?: string } | null;
                if (!user.is_system_admin && user.account_type === "system" && legacyAccountType?.key === "system_admin") {
                    user.is_system_admin = true;
                }
                if (!user.is_organisation_admin && user.account_type === "organisation" && legacyAccountType?.key === "organisation_owner") {
                    user.is_organisation_admin = true;
                }
                if (!user.account_label) {
                    user.account_label = user.is_system_admin ? "Trinu Administrator" : user.is_organisation_admin ? "Organisation Administrator" : user.access_group_name ?? (user.account_type === "system" ? "Terminal Staff" : "Organisation User");
                }
                const userPermissions = storedPermissions ? JSON.parse(storedPermissions) : [];

                storage.setItem("user", JSON.stringify(user));
                localStorage.removeItem("role");
                localStorage.removeItem("privileges");
                sessionStorage.removeItem("role");
                sessionStorage.removeItem("privileges");
                setMyDetails(user);
                setMyID(user.id);
                setRoute(storedRoute || "/portal");
                setPermissions(userPermissions);
                setAuth(true);
            } catch {
                clearStorage();
            }
        }

        setHydrated(true);
    }, [clearStorage]);

    useEffect(() => {
        if (!hydrated) return;

        fetchUser();
    }, [hydrated, fetchUser]);

    useEffect(() => {
        if (!hydrated) return;

        const handleVisibilityChange = () => {
            if (document.visibilityState === "visible") fetchUser();
        };

        const handleFocus = () => fetchUser();

        document.addEventListener("visibilitychange", handleVisibilityChange);
        window.addEventListener("focus", handleFocus);

        return () => {
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            window.removeEventListener("focus", handleFocus);
        };
    }, [hydrated, fetchUser]);

    const login = useCallback(async (data: LoginData) => {
        const storage = data.remember ? localStorage : sessionStorage;

        storage.setItem("remember", data.remember ? "1" : "0");

        storage.setItem("user", JSON.stringify(data.user));
        storage.setItem("route", data.route);
        storage.setItem("permissions", JSON.stringify(data.permissions));

        if (data.remember) {
            sessionStorage.removeItem("remember");
            sessionStorage.removeItem("user");
            sessionStorage.removeItem("route");
            sessionStorage.removeItem("role");
            sessionStorage.removeItem("privileges");
            sessionStorage.removeItem("permissions");
        } else {
            localStorage.removeItem("remember");
            localStorage.removeItem("user");
            localStorage.removeItem("route");
            localStorage.removeItem("role");
            localStorage.removeItem("privileges");
            localStorage.removeItem("permissions");
        }

        setMyDetails(data.user);
        setMyID(data.user.id);
        setRoute(data.route || "/portal");
        setPermissions(data.permissions || []);
        setAuth(true);
        await fetchUser();
    }, [fetchUser]);

    const hasPermission = useCallback(
        (permission: string) => {
            if (my_details?.is_system_admin || my_details?.is_organisation_admin) return true;
            if (permission === "acl:admin.configuration:view") {
                return permissions.some((item) => item.startsWith("acl:admin.configuration.") && item.endsWith(":view"));
            }
            return permissions.includes(permission);
        },
        [permissions, my_details]
    );

    const hasAnyPermission = useCallback(
        (required: string[]) => {
            if (my_details?.is_system_admin || my_details?.is_organisation_admin) return true;
            return required.some(permission => permissions.includes(permission));
        },
        [permissions, my_details]
    );

    const hasAllPermissions = useCallback(
        (required: string[]) => {
            if (my_details?.is_system_admin || my_details?.is_organisation_admin) return true;
            return required.every(permission => permissions.includes(permission));
        },
        [permissions, my_details]
    );

    const value = useMemo(
        () => ({
            auth,
            my_id,
            my_details,
            route,
            permissions,
            hydrated,
            detailsReady,
            setAuth,
            setMyID,
            setMyDetails,
            setRoute,
            setPermissions,
            setHydrated,
            setDetailsReady,
            login,
            logout,
            hasPermission,
            hasAnyPermission,
            hasAllPermissions,
            fetchUser
        }),
        [
            auth,
            my_id,
            my_details,
            route,
            permissions,
            hydrated,
            detailsReady,
            login,
            logout,
            hasPermission,
            hasAnyPermission,
            hasAllPermissions,
            fetchUser
        ]
    );

    return (
        <UserContext.Provider value={value}>
            {children}
        </UserContext.Provider>
    );
}
