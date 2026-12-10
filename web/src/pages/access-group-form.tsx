import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { AppShell, WorkspacePageHeader } from "@/components/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { http, type Resp } from "@/lib/httpClient";
import { accessActionLabel } from "@/lib/accessActions";
import UserContext from "@/lib/userContext";
import { ArrowLeft, KeyRound, RefreshCw, Save, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

type AccessPage = { key: string; name: string; path: string; scope: "system" | "organisation"; actions: string[] };
type AccessPermission = { page_key: string; action_key: string };
type AccessGroup = { id: string; name: string; description?: string; permissions: AccessPermission[] };
type AccessUser = { id: string; full_name: string; access_group_id: string | null; is_organisation_admin: boolean; is_system_admin: boolean };
type AccessPayload = { pages?: AccessPage[]; groups?: AccessGroup[]; users?: AccessUser[] };

const permissionId = (page: string, action: string) => `${page}:${action}`;
export function AccessGroupFormRoute() {
	const { my_details, hasPermission } = useContext(UserContext);
	const { groupId } = useParams();
	const location = useLocation();
	const navigate = useNavigate();
	const isSystem = my_details?.account_type === "system";
	const isAdmin = Boolean(my_details?.is_system_admin || my_details?.is_organisation_admin);
	const basePath = location.pathname.startsWith("/portal") ? "/portal" : "/admin";
	const accessControlPageKey = isSystem ? "admin.access_control" : "portal.access_control";
	const requiredGroupAction = groupId ? "edit" : "add";
	const canManageGroup = isAdmin || hasPermission(`acl:${accessControlPageKey}:${requiredGroupAction}`);
	const [pages, setPages] = useState<AccessPage[]>([]);
	const [groups, setGroups] = useState<AccessGroup[]>([]);
	const [users, setUsers] = useState<AccessUser[]>([]);
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const response = await http.get("/access-control/list/");
			const result = response.data as Resp;
			if (result.error) throw new Error(typeof result.data === "string" ? result.data : "Could not load the access group form.");
			const payload = (result.code ?? {}) as AccessPayload;
			const nextPages = Array.isArray(payload.pages) ? payload.pages : [];
			const nextGroups = Array.isArray(payload.groups) ? payload.groups : [];
			setPages(nextPages);
			setGroups(nextGroups);
			setUsers(Array.isArray(payload.users) ? payload.users : []);
			if (groupId) {
				const group = nextGroups.find((item) => item.id === groupId);
				if (!group) throw new Error("This access group could not be found.");
				setName(group.name);
				setDescription(group.description ?? "");
				const validPermissions = new Set(nextPages.flatMap((page) => page.actions.map((action) => permissionId(page.key, action))));
				setSelected(new Set(group.permissions.map((permission) => permissionId(permission.page_key, permission.action_key)).filter((key) => validPermissions.has(key))));
			} else {
				setName("");
				setDescription("");
				setSelected(new Set());
			}
		} catch (reason) {
			setError(reason instanceof Error ? reason.message : "Could not load the access group form.");
		} finally {
			setLoading(false);
		}
	}, [groupId]);

	useEffect(() => { void load(); }, [load]);
	const selectedGroup = useMemo(() => groups.find((group) => group.id === groupId), [groups, groupId]);
	const pagesByArea = useMemo(() => pages.reduce<Record<string, AccessPage[]>>((result, page) => {
		const area = page.key.split(".")[0] ?? "Other";
		(result[area] ??= []).push(page);
		return result;
	}, {}), [pages]);

	const togglePermission = (page: AccessPage, action: string) => {
		const key = permissionId(page.key, action);
		setSelected((current) => {
			const next = new Set(current);
			if (next.has(key)) {
				next.delete(key);
				if (action === "view") page.actions.forEach((item) => next.delete(permissionId(page.key, item)));
			} else {
				next.add(key);
				if (action !== "view") next.add(permissionId(page.key, "view"));
			}
			return next;
		});
	};
	const toggleAll = (page: AccessPage, checked: boolean) => setSelected((current) => {
		const next = new Set(current);
		[...new Set(["view", ...page.actions])].forEach((action) => checked ? next.add(permissionId(page.key, action)) : next.delete(permissionId(page.key, action)));
		return next;
	});
	const selectAll = () => setSelected(new Set(pages.flatMap((page) => [...new Set(["view", ...page.actions])].map((action) => permissionId(page.key, action)))));
	const clearAll = () => setSelected(new Set());

	const saveGroup = async () => {
		if (!canManageGroup) { toast.error(`You need ${requiredGroupAction} permission on Access control to save this group.`); return; }
		if (!name.trim()) { toast.error("Enter a name for this access group."); return; }
		if (!selected.size) { toast.error("Choose at least one page and action."); return; }
		setSaving(true);
		try {
			const permissions = [...selected].map((key) => {
				const [page_key, action_key] = key.split(":");
				return { page_key, action_key };
			});
			const response = await http.post("/access-control/save/", { id: groupId || undefined, name: name.trim(), description: description.trim(), permissions });
			const result = response.data as Resp;
			if (result.error) throw new Error(result.data || "Could not save this access group.");
			toast.success(groupId ? "Access group updated." : "Access group created.");
			navigate(`${basePath}/access-control`, { replace: true });
		} catch (reason) {
			toast.error(reason instanceof Error ? reason.message : "Could not save this access group.");
		} finally {
			setSaving(false);
		}
	};

	const selectedPageCount = new Set([...selected].map((key) => key.split(":")[0])).size;
	const assignedUserCount = users.filter((user) => user.access_group_id === groupId).length;

	return <AppShell title={groupId ? "Edit access group" : "New access group"} eyebrow={`${isSystem ? "Terminal" : "Organisation"} administration`}>
		<WorkspacePageHeader
			eyebrow="Access control · Access groups"
			title={groupId ? "Edit access group" : "Create an access group"}
			detail="Set a clear group name, then choose the pages and actions its members can use. Each user can belong to one group."
			actions={<Button variant="outline" onClick={() => navigate(`${basePath}/access-control`)} className="border-line bg-paper text-ink"><ArrowLeft className="size-4" /> Back to access control</Button>}
		/>
		{error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-coral/30 bg-coral/5 p-4 text-sm text-coral"><span>{error}</span><Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className={`mr-1 size-4 ${loading ? "animate-spin" : ""}`} /> Retry</Button></div>}
		{!canManageGroup && !loading && !error && <div className="rounded-xl border border-orange/30 bg-orange/5 p-4 text-sm text-ink">Your access group allows you to view Access control, but does not allow you to {requiredGroupAction} access groups.</div>}
		{canManageGroup && <>
			<section className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line">
				<div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_280px]">
					<div className="p-5 sm:p-6">
						<div className="flex items-center gap-3"><div className="grid size-11 shrink-0 place-items-center rounded-xl bg-orange/10 text-orange-deep"><KeyRound className="size-5" /></div><div><p className="font-display text-base font-bold text-ink">Group details</p><p className="mt-0.5 text-xs text-ink-soft">Choose a name people will recognize when assigning access.</p></div></div>
						<label className="mt-5 block max-w-2xl text-xs font-semibold text-ink-soft">Access group name<Input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} placeholder="For example: Gate In" className="mt-1.5 h-12 border-line bg-sand text-ink" /></label>
						<label className="mt-4 block max-w-2xl text-xs font-semibold text-ink-soft">Description <span className="font-normal">(optional)</span><Textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={3} placeholder="Briefly explain what this group can access and who it is for." className="mt-1.5 border-line bg-sand text-ink" /><span className="mt-1 block text-right font-normal">{description.length}/500</span></label>
					</div>
					<div className="border-t border-line bg-sand/60 p-5 lg:border-l lg:border-t-0 sm:p-6">
						<p className="font-mono text-[10px] uppercase tracking-[.14em] text-ink-soft">Current selection</p>
						<div className="mt-3 grid grid-cols-2 gap-3">
							<div className="rounded-xl bg-paper p-3 ring-1 ring-line"><p className="font-display text-xl font-bold text-ink">{selectedPageCount}</p><p className="mt-0.5 text-[11px] text-ink-soft">Pages enabled</p></div>
							<div className="rounded-xl bg-paper p-3 ring-1 ring-line"><p className="font-display text-xl font-bold text-ink">{selected.size}</p><p className="mt-0.5 text-[11px] text-ink-soft">Actions selected</p></div>
						</div>
						{groupId && <p className="mt-3 text-[11px] leading-5 text-ink-soft">{assignedUserCount} {assignedUserCount === 1 ? "user is" : "users are"} currently assigned to this group.</p>}
					</div>
				</div>
			</section>

			<section className="overflow-hidden rounded-2xl bg-paper ring-1 ring-line">
				<div className="border-b border-line p-5 sm:p-6">
					<div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
						<div className="flex items-center gap-3"><div className="grid size-11 shrink-0 place-items-center rounded-xl bg-orange/10 text-orange-deep"><ShieldCheck className="size-5" /></div><div><h2 className="font-display text-lg font-bold text-ink">Page access</h2><p className="mt-0.5 text-xs leading-5 text-ink-soft">Every page includes View. Add only the actions this group needs.</p></div></div>
						<div className="flex flex-wrap items-center gap-2 rounded-xl bg-sand/70 p-2">
							<span className="px-2 text-xs font-medium text-ink-soft">{selected.size} selected</span>
							<Button type="button" variant="outline" size="sm" onClick={selectAll} disabled={loading || pages.length === 0} className="border-line bg-paper text-ink">Select all</Button>
							<Button type="button" variant="outline" size="sm" onClick={clearAll} disabled={loading || selected.size === 0} className="border-line bg-paper text-ink">Deselect all</Button>
						</div>
					</div>
				</div>
				{loading ? <div className="p-12 text-center text-sm text-ink-soft">Loading pages…</div> : <div className="grid gap-4 bg-sand/40 p-4 sm:p-5 2xl:grid-cols-2">{Object.entries(pagesByArea).map(([area, areaPages]) => {
					const selectedInArea = areaPages.reduce((count, page) => count + [...new Set(["view", ...page.actions])].filter((action) => selected.has(permissionId(page.key, action))).length, 0);
					return <section key={area} className="overflow-hidden rounded-xl border border-line bg-paper shadow-sm">
						<header className="flex items-center justify-between gap-3 border-b border-line bg-paper px-4 py-3"><div><h3 className="font-mono text-[10px] font-semibold uppercase tracking-[.14em] text-ink-soft">{area.replaceAll("_", " ")}</h3><p className="mt-1 text-[11px] text-ink-soft">{areaPages.length} {areaPages.length === 1 ? "page" : "pages"}</p></div><span className="rounded-full bg-sand px-2.5 py-1 font-mono text-[10px] text-ink-soft">{selectedInArea} selected</span></header>
						<div className="divide-y divide-line">{areaPages.map((page) => {
							const actions = [...new Set(["view", ...page.actions])];
							const allSelected = actions.every((action) => selected.has(permissionId(page.key, action)));
							return <article key={page.key} className="p-4 transition-colors hover:bg-sand/30">
								<div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold text-ink">{page.name}</p><p className="mt-1 break-all font-mono text-[10px] text-ink-soft">{page.path}</p></div><label className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-lg border border-line bg-paper px-2.5 py-2 text-[10px] font-medium text-ink"><input className="size-3.5 accent-orange" type="checkbox" aria-label={`Select all ${page.name} actions`} checked={allSelected} onChange={(event) => toggleAll(page, event.target.checked)} /> All actions</label></div>
								<div className="mt-3 flex flex-wrap gap-2">{actions.map((action) => {
									const checked = selected.has(permissionId(page.key, action));
									return <label key={action} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors ${checked ? "border-orange/30 bg-orange/10 text-orange-deep" : "border-line bg-paper text-ink-soft hover:border-ink-soft/30"}`}><input className="size-3.5 accent-orange" type="checkbox" aria-label={`${accessActionLabel(page.key, action)} ${page.name}`} checked={checked} onChange={() => togglePermission(page, action)} />{accessActionLabel(page.key, action)}</label>;
								})}</div>
							</article>;
						})}</div>
					</section>;
				})}</div>}
			</section>

			{!loading && !error && <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-ink p-4 text-white shadow-xl ring-1 ring-white/10 sm:p-5"><div><p className="font-semibold">{selectedGroup ? `Editing ${selectedGroup.name}` : "Ready to create this group"}</p><p className="mt-1 text-xs text-white/70">{selectedPageCount} pages · {selected.size} actions · {assignedUserCount} assigned users</p></div><div className="flex gap-2"><Button variant="outline" onClick={() => navigate(`${basePath}/access-control`)} className="border-white/30 bg-transparent text-white hover:bg-white/10">Cancel</Button><Button onClick={() => void saveGroup()} disabled={saving || loading} className="bg-orange text-white hover:bg-orange-deep"><Save className="size-4" />{saving ? "Saving…" : groupId ? "Save changes" : "Create group"}</Button></div></div>}
		</>}
	</AppShell>;
}
