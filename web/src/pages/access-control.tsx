import { useCallback, useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AppShell, Metric, WorkspacePageHeader } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { http, type Resp } from "@/lib/httpClient";
import { accessActionLabel } from "@/lib/accessActions";
import UserContext from "@/lib/userContext";
import { KeyRound, LockKeyhole, Plus, RefreshCw, Search, ShieldCheck, Trash2, UserMinus, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";

type AccessPage = { key: string; name: string; path: string; api_path?: string; scope: "system" | "organisation"; actions: string[]; is_custom?: boolean };
type AccessPermission = { page_key: string; action_key: string };
type AccessGroup = { id: string; name: string; description?: string; scope: string; permissions: AccessPermission[]; permission_count: number; assigned_users: number; created_at: string };
type AccessUser = { id: string; full_name: string; email: string; access_group_id: string | null; access_group_name: string | null; is_organisation_admin: boolean; is_system_admin: boolean };
type AccessPayload = { pages?: AccessPage[]; groups?: AccessGroup[]; users?: AccessUser[] };

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join("").toUpperCase();

export default function AccessControlRoute() {
	const { my_details, hasPermission } = useContext(UserContext);
	const location = useLocation();
	const navigate = useNavigate();
	const [pages, setPages] = useState<AccessPage[]>([]);
	const [groups, setGroups] = useState<AccessGroup[]>([]);
	const [users, setUsers] = useState<AccessUser[]>([]);
	const [memberSearch, setMemberSearch] = useState<Record<string, string>>({});
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [savingUserId, setSavingUserId] = useState("");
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
			const payload = (result.code ?? {}) as AccessPayload;
			setPages(Array.isArray(payload.pages) ? payload.pages : []);
			setGroups(Array.isArray(payload.groups) ? payload.groups : []);
			setUsers(Array.isArray(payload.users) ? payload.users : []);
		} catch (reason) {
			setPages([]);
			setGroups([]);
			setUsers([]);
			setError(reason instanceof Error ? reason.message : "Could not load access control.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => { void load(); }, [load]);

	const assignUser = async (userId: string, groupId: string) => {
		if (!canAssignUsers) { toast.error("You do not have permission to assign access groups."); return; }
		setSavingUserId(userId);
		try {
			const response = await http.post("/access-control/assign/", { user_id: userId, access_group_id: groupId });
			const result = response.data as Resp;
			if (result.error) throw new Error(result.data || "Could not update the user access.");
			toast.success(groupId ? "User added to the access group." : "User removed from the access group.");
			await load();
		} catch (reason) {
			toast.error(reason instanceof Error ? reason.message : "Could not update the user access.");
		} finally {
			setSavingUserId("");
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
			toast.success("Access group deleted. Its former members no longer have this group’s permissions.");
			setDeleteTarget(null);
			setConfirmName("");
			await load();
		} catch (reason) {
			toast.error(reason instanceof Error ? reason.message : "Could not delete this access group.");
		} finally {
			setSaving(false);
		}
	};

	const assignedCount = users.filter((user) => user.access_group_id).length;
	const accountUserLabel = isSystem ? "terminal operator" : "organisation";

	return <AppShell title="Access control" eyebrow={`${isSystem ? "Terminal" : "Organisation"} administration`}>
		<WorkspacePageHeader eyebrow="Access control · Permissions and members" title="Manage access groups" detail={`Review each group’s page access and members. Search ${accountUserLabel} users to add them; a user can belong to one group at a time.`} actions={<Button variant="outline" onClick={() => void load()} disabled={loading} className="border-line bg-paper text-ink"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh</Button>} />
		{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>Retry</Button></div>}

		<div className="grid gap-3 sm:grid-cols-3"><Metric label="Access groups" value={loading ? "…" : String(groups.length)} detail="Defined for this account" tone="info" icon={ShieldCheck} /><Metric label="Users assigned" value={loading ? "…" : String(assignedCount)} detail="Each person has one group" tone="success" icon={Users} /><Metric label="Pages available" value={String(pages.length)} detail="Page access and actions" icon={KeyRound} /></div>

		<section className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line">
			<div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5"><div><h2 className="font-display text-lg font-bold text-ink">Access groups and members</h2><p className="mt-1 text-xs text-ink-soft">Each group shows its permissions and assigned users below.</p></div>{canAddGroup && <Button onClick={() => navigate(`${basePath}/access-control/groups/new`)} className="bg-orange text-white hover:bg-orange-deep"><Plus className="size-4" /> New group</Button>}</div>
			{loading ? <p className="p-10 text-center text-sm text-ink-soft">Loading groups, permissions, and users…</p> : groups.length ? <div className="divide-y divide-line">{groups.map((group) => {
				const members = users.filter((user) => user.access_group_id === group.id);
				const search = (memberSearch[group.id] ?? "").trim().toLowerCase();
				const matches = search ? users.filter((user) => user.access_group_id !== group.id && `${user.full_name} ${user.email} ${user.access_group_name ?? ""}`.toLowerCase().includes(search)).slice(0, 8) : [];
				return <article key={group.id} className="p-5 sm:p-6">
					<div className="flex flex-wrap items-start gap-4"><div className="grid size-11 shrink-0 place-items-center rounded-xl bg-sand text-orange-deep"><LockKeyhole className="size-5" /></div><div className="min-w-0 flex-1"><h3 className="font-display text-base font-bold text-ink">{group.name}</h3><p className="mt-1 text-sm leading-5 text-ink-soft">{group.description?.trim() || "No description has been added."}</p><p className="mt-2 text-xs text-ink-soft">{group.permission_count} permissions · {members.length} {members.length === 1 ? "member" : "members"}</p></div><div className="flex shrink-0 gap-2">{canEditGroup && <Button variant="outline" size="sm" onClick={() => navigate(`${basePath}/access-control/groups/${group.id}/edit`)} className="border-line bg-paper text-ink">Edit group</Button>}{canDeleteGroup && <Button variant="outline" size="sm" onClick={() => { setDeleteTarget(group); setConfirmName(""); }} className="border-coral/30 bg-paper text-coral"><Trash2 className="size-3.5" /> Delete</Button>}</div></div>

					<div className="mt-5"><h4 className="font-mono text-[10px] font-semibold uppercase tracking-[.14em] text-ink-soft">Access included</h4>{group.permissions.length ? <div className="mt-2 flex flex-wrap gap-2">{group.permissions.map((permission) => {
						const pageName = pages.find((page) => page.key === permission.page_key)?.name ?? permission.page_key;
						return <span key={`${permission.page_key}:${permission.action_key}`} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-sand/55 px-2.5 py-1.5 text-[11px] text-ink"><span className="font-medium">{pageName}</span><span className="text-ink-soft">· {accessActionLabel(permission.page_key, permission.action_key)}</span></span>;
					})}</div> : <p className="mt-2 text-xs text-ink-soft">No page permissions are assigned to this group.</p>}</div>

					<div className="mt-5 grid gap-5 border-t border-line pt-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,.8fr)]">
						<div><div className="flex items-center justify-between gap-3"><h4 className="font-mono text-[10px] font-semibold uppercase tracking-[.14em] text-ink-soft">Users in this group</h4><span className="rounded-full bg-sand px-2.5 py-1 font-mono text-[10px] text-ink-soft">{members.length}</span></div>
							{members.length ? <div className="mt-3 divide-y divide-line rounded-xl border border-line">{members.map((user) => <div key={user.id} className="flex flex-wrap items-center gap-3 p-3"><div className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-[10px] font-semibold text-sand">{initials(user.full_name)}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{user.full_name}</p><p className="truncate text-xs text-ink-soft">{user.email}</p></div>{canAssignUsers ? <Button variant="outline" size="sm" onClick={() => void assignUser(user.id, "")} disabled={savingUserId === user.id} aria-label={`Remove ${user.full_name} from ${group.name}`} className="border-line bg-paper text-ink"><UserMinus className="size-3.5" /> Remove</Button> : <span className="text-[10px] text-ink-soft">View only</span>}</div>)}</div> : <p className="mt-3 rounded-xl border border-dashed border-line p-4 text-xs text-ink-soft">No users have been added to this group.</p>}
						</div>

						<div><h4 className="font-mono text-[10px] font-semibold uppercase tracking-[.14em] text-ink-soft">Add a user</h4>{canAssignUsers ? <><label className="relative mt-3 block"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-soft" /><Input value={memberSearch[group.id] ?? ""} onChange={(event) => setMemberSearch((current) => ({ ...current, [group.id]: event.target.value }))} placeholder={`Search ${isSystem ? "terminal operators" : "organisation users"}`} className="h-10 border-line bg-sand pl-9 text-sm" /></label>
							{search ? matches.length ? <div className="mt-2 divide-y divide-line rounded-xl border border-line">{matches.map((user) => <div key={user.id} className="flex flex-wrap items-center gap-3 p-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{user.full_name}</p><p className="truncate text-xs text-ink-soft">{user.email}{user.access_group_name ? ` · Currently in ${user.access_group_name}` : " · No access group"}</p></div><Button size="sm" onClick={() => void assignUser(user.id, group.id)} disabled={savingUserId === user.id} className="bg-orange text-white hover:bg-orange-deep"><UserPlus className="size-3.5" />{user.access_group_id ? "Move here" : "Add"}</Button></div>)}</div> : <p className="mt-2 rounded-xl border border-dashed border-line p-4 text-xs text-ink-soft">No eligible {isSystem ? "terminal operators" : "organisation users"} match “{memberSearch[group.id]}”.</p> : <p className="mt-2 text-xs text-ink-soft">Search by name or email. Administrators are not assignable to access groups.</p>}
							</> : <p className="mt-3 rounded-xl bg-sand/60 p-4 text-xs leading-5 text-ink-soft">You can view this group but cannot assign or remove members.</p>}</div>
					</div>
				</article>;
			})}</div> : !error && <div className="p-10 text-center"><ShieldCheck className="mx-auto size-8 text-ink-soft" /><p className="mt-3 text-sm font-semibold text-ink">No access groups yet</p><p className="mt-1 text-xs text-ink-soft">{canAddGroup ? "Create an access group to define which pages and actions users can access." : "No access groups have been created for this account."}</p></div>}
		</section>

		{deleteTarget && <section className="rounded-2xl border border-coral/25 bg-coral/5 p-5"><p className="text-sm font-semibold text-ink">Delete “{deleteTarget.name}”?</p><p className="mt-1 text-xs leading-5 text-ink-soft">Assigned users will lose this group’s permissions. Type the group name to confirm.</p><div className="mt-3 flex flex-wrap gap-2"><Input value={confirmName} onChange={(event) => setConfirmName(event.target.value)} placeholder={deleteTarget.name} className="max-w-sm border-line bg-white" /><Button variant="outline" onClick={() => { setDeleteTarget(null); setConfirmName(""); }} className="border-line bg-paper text-ink">Cancel</Button><Button onClick={() => void deleteGroup()} disabled={saving || confirmName !== deleteTarget.name} className="bg-coral text-white hover:bg-coral/90"><Trash2 className="size-3.5" /> Confirm delete</Button></div></section>}

		<div className="rounded-xl border border-orange/20 bg-orange/5 p-4 text-xs leading-5 text-ink-soft">Administrators retain full access and cannot be assigned to a group. A user can belong to one group; moving them to another group replaces their current assignment. Access is checked when they open a page and on protected write actions.</div>
	</AppShell>;
}
