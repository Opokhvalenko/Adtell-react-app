import { forwardRef } from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
	variant?: Variant;
};

const base = [
	"inline-flex items-center justify-center gap-2 select-none",
	"h-10 px-4 rounded-card text-sm font-medium",
	"transition-colors duration-150",
	"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-page",
	"disabled:opacity-50 disabled:cursor-not-allowed",
].join(" ");

const variants: Record<Variant, string> = {
	primary:
		"bg-accent-solid text-white font-semibold hover:bg-accent-solid-hover focus-visible:ring-accent",
	secondary:
		"border border-border bg-surface text-fg hover:bg-surface-2 focus-visible:ring-accent",
	ghost: "text-fg hover:bg-surface-2 focus-visible:ring-accent",
	danger:
		"bg-red-700 text-white font-semibold hover:bg-red-800 focus-visible:ring-red-500",
};

export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
	{ className, variant = "secondary", type = "button", ...props },
	ref,
) {
	return (
		<button
			ref={ref}
			type={type}
			className={cn(base, variants[variant], className)}
			{...props}
		/>
	);
});
