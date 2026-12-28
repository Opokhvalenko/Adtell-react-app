import { forwardRef } from "react";
import { cn } from "@/lib/cn";

export type Variant =
	"primary" | "secondary" | "ghost" | "danger" | "dangerQuiet" | "toggle";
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
	// A finger needs 44 px; a mouse keeps the compact sizes
	md: "h-10 pointer-coarse:min-h-11 px-4",
	sm: "h-9 pointer-coarse:min-h-11 px-3",
	icon: "size-9 pointer-coarse:size-11 shrink-0",
};

const variants: Record<Variant, string> = {
	// `aria-disabled` (focusable, with a reason) looks disabled and does not react to hover
	primary:
		"bg-accent-solid text-on-accent font-semibold hover:bg-accent-solid-hover focus-visible:ring-accent aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-accent-solid",
	secondary:
		"border border-border bg-surface text-fg hover:bg-surface-2 focus-visible:ring-accent aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-surface",
	ghost: "text-fg hover:bg-surface-2 focus-visible:ring-accent",
	danger:
		"bg-red-700 text-white font-semibold hover:bg-red-800 focus-visible:ring-red-500",
	// A destructive action repeated on every row: red text on the plain button, so it does not
	// outshout the page; the solid `danger` stays for the confirm step
	dangerQuiet:
		"border border-border bg-surface text-danger font-semibold hover:bg-surface-2 focus-visible:ring-danger aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-surface",
	// An on/off choice: the caller sets `aria-pressed`; `aria-disabled` keeps it focusable and its
	// look (a locked pressed button must not look less pressed than an unpressed one)
	toggle:
		"border border-border bg-surface-2/50 text-fg hover:bg-surface aria-pressed:border-accent aria-pressed:bg-surface aria-disabled:cursor-not-allowed focus-visible:ring-accent",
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
