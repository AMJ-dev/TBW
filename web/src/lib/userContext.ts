import { createContext } from "react";

export interface User {
    id: string;
    email?: string;
    full_name?: string;
    phone?: string;
    pics?: string;
    account_type?: "system" | "organisation";
    account_status?: "active" | "rejected" | "pending_approval";
    organisation_status?: string
    is_organisation_admin?: boolean;
    is_system_admin?: boolean;
    access_group_id?: string | null;
    access_group_name?: string | null;
    account_label?: string;
    access_control_enabled?: boolean;
    access_pages?: Array<{ key: string; name: string; path: string; api_path?: string; actions: string[]; scope?: string; is_custom?: boolean }>;
}

export interface LoginData {
    remember: boolean;
    user: User;
    route: string;
    permissions: string[];
}

export interface AuthContextValue {
    auth: boolean;
    my_id: string | null;
    my_details: User | null;
    route: string;
    permissions: string[];
    hydrated: boolean;
    detailsReady: boolean;
    setAuth: (next: boolean) => void;
    setMyID: (next: string | null) => void;
    setMyDetails: (next: User | null) => void;
    setRoute: (next: string) => void;
    setPermissions: (next: string[]) => void;
    setHydrated: (next: boolean) => void;
    setDetailsReady: (next: boolean) => void;
    login: (data: LoginData) => Promise<void>;
    logout: () => void;
    hasPermission: (permission: string) => boolean;
    hasAnyPermission: (permissions: string[]) => boolean;
    hasAllPermissions: (permissions: string[]) => boolean;
}

export const defaultValue: AuthContextValue = {
    auth: false,
    my_id: null,
    my_details: null,
    route: "/portal",
    permissions: [],
    hydrated: false,
    detailsReady: false,
    setAuth: () => {},
    setMyID: () => {},
    setMyDetails: () => {},
    setRoute: () => {},
    setPermissions: () => {},
    setHydrated: () => {},
    setDetailsReady: () => {},
    login: async () => {},
    logout: () => {},
    hasPermission: () => false,
    hasAnyPermission: () => false,
    hasAllPermissions: () => false,
};

const UserContext = createContext<AuthContextValue>(defaultValue);

export default UserContext;
