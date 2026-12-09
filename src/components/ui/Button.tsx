import { forwardRef } from "react";
import { cn } from "@/lib/cn";

export type Variant = "primary" | "secondary" | "ghost" | "danger";
/** `cn` only joins classes, so sizes live here instead of being overridden by className. */
export type Size = "md" | "sm" | "icon";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: Variant;
	size?: Size;
};

const base = [
	"inline-flex items-center justify-center gap-2 select-none",
	"rounded-card text-sm font-medium",
	"transition-colors duration-150",
	"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-page",
	"disabled:opacity-50 disabled:cursor-not-allowed",
].join(" ");

const sizes: Record<Size, string> = {
	md: "h-10 px-4",
	sm: "h-9 px-3",
	icon: "size-9 shrink-0",
};

const variants: Record<Variant, string> = {
	primary:
		"bg-accent-solid text-on-accent font-semibold hover:bg-accent-solid-hover focus-visible:ring-accent",
	secondary:
		"border border-border bg-surface text-fg hover:bg-surface-2 focus-visible:ring-accent",
	ghost: "text-fg hover:bg-surface-2 focus-visible:ring-accent",
	danger:
		"bg-red-700 text-white font-semibold hover:bg-red-800 focus-visible:ring-red-500",
};

/**
 * The button look for another element: a React Router `<Link>` that acts as a call to action
 * gets these classes, so there is never an `<a>` inside a `<button>`.
 */
export function buttonClasses(
	variant: Variant = "secondary",
	size: Size = "md",
	className?: string,
): string {
	return cn(base, sizes[size], variants[variant], className);
}

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
	{ className, variant = "secondary", size = "md", type = "button", ...props },
	ref,
) {
	return (
		<button
			ref={ref}
			type={type}
			className={buttonClasses(variant, size, className)}
			{...props}
		/>
	);
});
