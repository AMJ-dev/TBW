import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { useContext } from "react";
import { useLocation } from "react-router-dom";
import UserContext from "@/lib/userContext";
import { accessPageForPath } from "@/lib/accessCatalog";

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

function inferButtonAction(label: string): string | null {
  const text = label.toLowerCase().replace(/\s+/g, " ").trim();
  if (!text) return null;
	if (/\b(export|download)\b/.test(text)) return "export";
	if (/\bnew intake\b/.test(text)) return "new_intake";
	if (/\bnew receiving\b|\b(?:save|submit|confirm|complete) receiving\b/.test(text)) return "new_receiving";
	if (/\bnew placement\b|\b(?:save|submit|complete) placement\b/.test(text)) return "new_placement";
	if (/\bapprove\b/.test(text)) return "approve";
	if (/\breject\b/.test(text)) return "reject";
	if (/\bmanage two.factor\b/.test(text)) return "edit";
	if (/\b(?:suspend|reactivate|reset mfa)\b/.test(text)) return "manage";
	if (/\b(?:submit|save) (?:document )?review\b/.test(text)) return "edit";
	if (/\bmanage\b/.test(text)) return "manage";
	if (/\b(search|filter|refresh|retry|try again|print|view|open|details|back|close|cancel|clear|all|next|previous|continue|help|copy|select|profile|notifications|logout|sign out|generate report|run report|preview)\b/.test(text)) return "view";
  if (/\breport\b/.test(text) && /\b(generate|run|preview|download|export)\b/.test(text)) return "view";
  if (/\b(delete|remove|revoke|erase)\b/.test(text)) return "delete";
  if (/\b(add|create|new|invite|book|upload|record|pay|issue|apply|submit|remittance)\b/.test(text)) return "add";
  if (/\b(edit|update|save|approve|reject|release|transition|start|finish|review|verify|reconcile|change|resolve|flag|suspend|assign|unassign|admit|refer|complete|receive|gate.in|gate.out)\b/.test(text)) return "edit";
  return null;
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const { my_details, hasPermission, hasAnyPermission } = useContext(UserContext);
    const location = useLocation();
    const administrator = Boolean(my_details?.is_system_admin || my_details?.is_organisation_admin);
    if (my_details?.access_control_enabled && !administrator) {
		const childProps = asChild && React.isValidElement(props.children)
			? (props.children.props as { to?: unknown })
			: undefined;
		const destination = typeof childProps?.to === "string" ? childProps.to.split(/[?#]/, 1)[0] : "";
		const page = accessPageForPath(destination || location.pathname, my_details?.access_pages);
      if (page) {
        const label = `${props["aria-label"] ?? ""} ${buttonText(props.children)}`;
			const action = (props as typeof props & { "data-access-action"?: string })["data-access-action"] || inferButtonAction(label);
        if (action && !hasPermission(`acl:${page}:${action}`)) return null;
        const isSubmit = props.type === "submit" || (!asChild && props.type === undefined && typeof props.onClick !== "function");
        if (isSubmit && !action && !hasAnyPermission([`acl:${page}:add`, `acl:${page}:edit`, `acl:${page}:delete`])) return null;
      }
    }
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
