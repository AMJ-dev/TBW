import { useCallback, useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AppShell, Metric, WorkspacePageHeader } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";
import UserContext from "@/lib/userContext";
import { KeyRound, LockKeyhole, Plus, RefreshCw, ShieldCheck, Trash2, Users } from "lucide-react";
import { toast } from "sonner";

type AccessPage = { key: string; name: string; path: string; api_path?: string; scope: "system" | "organisation"; actions: string[]; is_custom?: boolean };
type AccessPermission = { page_key: string; action_key: string };
type AccessGroup = { id: string; name: string; scope: string; permissions: AccessPermission[]; permission_count: number; assigned_users: number; created_at: string };
type AccessUser = { id: string; full_name: string; email: string; access_group_id: string | null; access_group_name: string | null; is_organisation_admin: boolean; is_system_admin: boolean };

export default function AccessControlRoute() {
	const { my_details, hasPermission } = useContext(UserContext);
	const location = useLocation();
	const navigate = useNavigate();
	const [pages, setPages] = useState<AccessPage[]>([]);
	const [groups, setGroups] = useState<AccessGroup[]>([]);
	const [users, setUsers] = useState<AccessUser[]>([]);
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");
	const [deleteTarget, setDeleteTarget] = useState<AccessGroup | null>(null);
	const [confirmName, setConfirmName] = useState("");
	const isSystem = my_details?.account_type === "system";
	const isAdmin = Boolean(my_details?.is_system_admin || my_details?.is_organisation_admin);
	const basePath = location.pathname.startsWith("/portal") ? "/portal" : "/admin";
	const accessControlPageKey = isSystem ? "admin.access_control" : "portal.access_control";
	const canPerform = (action: string) => isAdmin || hasPermission(`acl:${accessControlPageKey}:${action}`);
	const canAddGroup = canPerform("add");
	const canEditGroup = canPerform("edit");
	const canDeleteGroup = canPerform("delete");
	const canAssignUsers = canPerform("assign");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/access-control/list/");
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.data === "string" ? result.data : "Could not load access control.");
			const payload = (result.code ?? {}) as { pages?: AccessPage[]; groups?: AccessGroup[]; users?: AccessUser[] };
			setPages(Array.isArray(payload.pages) ? payload.pages : []);
			setGroups(Array.isArray(payload.groups) ? payload.groups : []);
			setUsers(Array.isArray(payload.users) ? payload.users : []);
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : "Could not load access control.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { void load(); }, [load]);
	const assignUser = async (userId: string, groupId: string) => {
		if (!canAssignUsers) { toast.error("You do not have permission to assign access groups."); return; }
		try {
			const response = await http.post("/access-control/assign/", { user_id: userId, access_group_id: groupId });
			const result = response.data as Resp;
			if (result.error) throw new Error(result.data || "Could not update the user access.");
			toast.success("User access updated.");
			await load();
		} catch (reason) {
			toast.error(reason instanceof Error ? reason.message : "Could not update the user access.");
		}
	};

	const deleteGroup = async () => {
		if (!canDeleteGroup) { toast.error("You do not have permission to delete access groups."); return; }
		if (!deleteTarget || confirmName !== deleteTarget.name) return;
		setSaving(true);
		try {
			const response = await http.post("/access-control/delete/", { id: deleteTarget.id, confirm_name: confirmName });
			const result = response.data as Resp;
			if (result.error) throw new Error(result.data || "Could not delete this access group.");
			toast.success("Access group deleted. Its members will need a group to use controlled pages.");
			setDeleteTarget(null);
			setConfirmName("");
			await load();
		} catch (reason) {
			toast.error(reason instanceof Error ? reason.message : "Could not delete this access group.");
		} finally {
			setSaving(false);
		}
	};

	return <AppShell title="Access control" eyebrow={`${isSystem ? "Terminal" : "Organisation"} administration`}>
		<WorkspacePageHeader eyebrow="Access control · Permissions" title="Give each user the access they need" detail="View access groups and manage only the group actions granted to you. Account administrators keep full access." actions={<Button variant="outline" onClick={() => void load()} disabled={loading} className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>} />
		{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>Retry</Button></div>}
		<>
			<div className="grid gap-3 sm:grid-cols-3"><Metric label="Access groups" value={loading ? "…" : String(groups.length)} detail="Saved for this account" tone="info" icon={ShieldCheck} /><Metric label="People assigned" value={loading ? "…" : String(users.filter((user) => user.access_group_id).length)} detail="Each person has one group" tone="success" icon={Users} /><Metric label="Pages available" value={String(pages.length)} detail="View plus page actions" icon={KeyRound} /></div>

			<section className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5"><div><h2 className="font-display text-lg font-bold text-ink">Access groups</h2><p className="mt-1 text-xs text-ink-soft">A user can belong to one access group at a time.</p></div>{canAddGroup && <Button onClick={() => navigate(`${basePath}/access-control/groups/new`)} className="bg-orange text-white hover:bg-orange-deep"><Plus className="size-4" /> New group</Button>}</div>
				{loading ? <p className="p-8 text-center text-sm text-ink-soft">Loading access groups…</p> : groups.length ? <div className="divide-y divide-line">{groups.map((group) => <article key={group.id} className="flex flex-wrap items-center gap-4 p-4"><div className="grid size-10 place-items-center rounded-xl bg-sand text-orange-deep"><LockKeyhole className="size-4" /></div><div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-ink">{group.name}</h3><p className="mt-1 text-xs text-ink-soft">{group.permission_count} permissions · {group.assigned_users} users</p></div>{canEditGroup && <Button variant="outline" size="sm" onClick={() => navigate(`${basePath}/access-control/groups/${group.id}/edit`)} className="border-line bg-paper text-ink">Edit</Button>}{canDeleteGroup && <Button variant="outline" size="sm" onClick={() => { setDeleteTarget(group); setConfirmName(""); }} className="border-coral/30 bg-paper text-coral"><Trash2 className="size-3.5" /> Delete</Button>}</article>)}</div> : !error && <div className="p-9 text-center"><ShieldCheck className="mx-auto size-7 text-ink-soft" /><p className="mt-3 text-sm font-semibold text-ink">No access groups yet</p><p className="mt-1 text-xs text-ink-soft">{canAddGroup ? "Create one to define the page and action permissions for your users." : "No access groups have been created for this account."}</p></div>}
				{deleteTarget && <div className="border-t border-coral/20 bg-coral/5 p-5"><p className="text-sm font-semibold text-ink">Delete “{deleteTarget.name}”?</p><p className="mt-1 text-xs leading-5 text-ink-soft">Users assigned to this group will lose its permissions. Type the group name to confirm.</p><div className="mt-3 flex flex-wrap gap-2"><Input value={confirmName} onChange={(event) => setConfirmName(event.target.value)} placeholder={deleteTarget.name} className="max-w-sm border-line bg-white" /><Button variant="outline" onClick={() => { setDeleteTarget(null); setConfirmName(""); }} className="border-line bg-paper text-ink">Cancel</Button><Button onClick={() => void deleteGroup()} disabled={saving || confirmName !== deleteTarget.name} className="bg-coral text-white hover:bg-coral/90">Confirm delete</Button></div></div>}
			</section>

			<section className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line">
				<div className="border-b border-line p-5"><h2 className="font-display text-lg font-bold text-ink">User access assignment</h2><p className="mt-1 text-xs text-ink-soft">Administrators are excluded because they always have full access.</p></div>
				{loading ? <p className="p-8 text-center text-sm text-ink-soft">Loading users…</p> : users.length ? <div className="divide-y divide-line">{users.map((user) => <div key={user.id} className="flex flex-wrap items-center gap-3 px-5 py-4"><div className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-xs font-semibold text-sand">{user.full_name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</div><div className="min-w-[210px] flex-1"><p className="text-sm font-semibold text-ink">{user.full_name}</p><p className="text-xs text-ink-soft">{user.email}</p></div><span className="mr-auto rounded-full bg-sand px-2.5 py-1 text-[10px] uppercase tracking-wide text-ink-soft">{user.is_system_admin ? "Trinu administrator" : user.is_organisation_admin ? "Organisation administrator" : isSystem ? "Terminal staff" : "Organisation user"}</span>{canAssignUsers ? <label className="w-full max-w-xs"><span className="sr-only">Access group for {user.full_name}</span><select value={user.access_group_id ?? ""} onChange={(event) => void assignUser(user.id, event.target.value)} className="h-10 w-full rounded-md border border-line bg-white px-3 text-sm text-ink"><option value="">No access group</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label> : <span className="text-xs text-ink-soft">View only</span>}</div>)}</div> : <p className="p-8 text-center text-sm text-ink-soft">No eligible users are available for assignment.</p>}
			</section>
			<div className="rounded-xl border border-orange/20 bg-orange/5 p-4 text-xs leading-5 text-ink-soft">Page access is checked when a user opens a page and again by protected API requests. Assign a group to each user who needs access to controlled pages.</div>
		</>
	</AppShell>;
}
