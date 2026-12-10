import { useContext } from "react";
import {
	NavLink,
	useLocation,
	useParams,
	type NavLinkProps,
} from "react-router-dom";
import UserContext from "@/lib/userContext";
import { accessActionForPath, accessPageForPath } from "@/lib/accessCatalog";
import { inferAccessAction } from "@/lib/accessActions";

type LinkProps = Omit<NavLinkProps, "to" | "className"> & {
	to: string;
	params?: Record<string, string> | undefined;
	className?: string | undefined;
	activeProps?: { className?: string } | undefined;
	activeOptions?: { exact?: boolean } | undefined;
	"data-access-action"?: string | undefined;
};

function linkText(node: unknown): string {
	if (typeof node === "string" || typeof node === "number") return String(node);
	if (Array.isArray(node)) return node.map(linkText).join(" ");
	if (typeof node === "function") return "";
	if (node && typeof node === "object" && "props" in node) return linkText((node.props as { children?: unknown }).children);
	return "";
}

export function Link({
	to,
	params,
	className,
	activeProps,
	activeOptions,
	"data-access-action": explicitAction,
	...props
}: LinkProps) {
	const { my_details, hasPermission } = useContext(UserContext);
	const location = useLocation();
	const resolvedTo = Object.entries(params ?? {}).reduce(
		(path, [key, value]) =>
			path.replace(`:${key}`, value).replace(`$${key}`, value),
		to
	);
	const destination = resolvedTo.split(/[?#]/, 1)[0] ?? "";
	const administrator = Boolean(my_details?.is_system_admin || my_details?.is_organisation_admin);
	if (!administrator) {
		const page = accessPageForPath(destination || location.pathname, my_details?.access_pages);
		if (page) {
			const pageActions = my_details?.access_pages?.find((item) => item.key === page)?.actions ?? [];
			const pathAction = accessActionForPath(destination);
			const action = explicitAction || pathAction || inferAccessAction(`${props["aria-label"] ?? ""} ${linkText(props.children)}`, pageActions) || "view";
			if (!hasPermission(`acl:${page}:view`) || (action !== "view" && !hasPermission(`acl:${page}:${action}`))) return null;
		}
	}

	return (
		<NavLink
			{...props}
			data-access-action={explicitAction}
			to={resolvedTo}
			{...(activeOptions?.exact === undefined
				? {}
				: { end: activeOptions.exact })}
			className={({ isActive }) =>
				[className, isActive ? activeProps?.className : undefined]
					.filter(Boolean)
					.join(" ")
			}
		/>
	);
}

export { useParams };
