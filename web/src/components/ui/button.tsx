import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { useContext } from "react";
import { useLocation } from "react-router-dom";
import UserContext from "@/lib/userContext";
import { accessActionForPath, accessPageForPath } from "@/lib/accessCatalog";
import { inferAccessAction } from "@/lib/accessActions";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        outline:
          "border border-input bg-background shadow-sm hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-md px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function buttonText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(buttonText).join(" ");
  if (React.isValidElement(node)) return buttonText((node.props as { children?: React.ReactNode }).children);
  return "";
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  unstyled?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, unstyled = false, ...props }, ref) => {
	const { my_details, hasPermission } = useContext(UserContext);
    const location = useLocation();
    const administrator = Boolean(my_details?.is_system_admin || my_details?.is_organisation_admin);
	if (!administrator) {
		const childProps = asChild && React.isValidElement(props.children)
			? (props.children.props as { to?: unknown; "data-access-action"?: unknown })
			: undefined;
		const destination = typeof childProps?.to === "string" ? childProps.to.split(/[?#]/, 1)[0] : "";
		const page = accessPageForPath(destination || location.pathname, my_details?.access_pages);
      if (page) {
        const label = `${props["aria-label"] ?? ""} ${props.title ?? ""} ${buttonText(props.children)}`;
		const explicitAction = (props as typeof props & { "data-access-action"?: string })["data-access-action"]
			|| (typeof childProps?.["data-access-action"] === "string" ? childProps["data-access-action"] : undefined);
		const pageActions = my_details?.access_pages?.find((item) => item.key === page)?.actions ?? [];
		const isSubmit = props.type === "submit" || (!asChild && props.type === undefined && typeof props.onClick !== "function");
		const pathAction = accessActionForPath(destination || location.pathname);
		let inferredAction = props.role === "switch" ? "edit" : inferAccessAction(label, pageActions);
		if (isSubmit && inferredAction === "edit" && pageActions.includes("add") && !pageActions.includes("edit")) inferredAction = "add";
		const action = explicitAction || (pathAction && (isSubmit || inferredAction !== "view") ? pathAction : inferredAction || pathAction);
		if (!hasPermission(`acl:${page}:view`)) return null;
		if (action && !hasPermission(`acl:${page}:${action}`)) return null;
		const readOnlySubmit = explicitAction === "view" || /\b(search|filter|generate report|run report|preview report)\b/i.test(label);
		if (isSubmit && (!action || action === "view") && !readOnlySubmit) {
			const mutableActions = pageActions.filter((candidate) => !["view", "export"].includes(candidate));
			const submitAction = pathAction && pathAction !== "view" ? pathAction : mutableActions.length === 1 ? mutableActions[0] : null;
			if (!submitAction || !hasPermission(`acl:${page}:${submitAction}`)) return null;
		}
      }
    }
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={unstyled ? cn(className) : cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
