import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

type StatTileProps = {
	label: string;
	/** The number as text, or a placeholder while it loads */
	value: ReactNode;
	/** Why the value is 0 or a dash, so an empty range does not read as an error */
	hint?: string | null;
	/** Keeps a line for a hint that may come later, so it does not move what stands below. */
	keepHintLine?: boolean;
	/** `li` when the tiles form a list */
	as?: "div" | "li";
};

/** A number tile (Stats totals, Advertise audience): label, number, hint. It is not a control. */
export function StatTile({
	label,
	value,
	hint,
	keepHintLine = false,
	as: Tag = "div",
}: StatTileProps) {
	return (
		<Tag className="min-w-0 rounded-card border border-border bg-surface p-3 text-left sm:p-4">
			<span className="block truncate text-xs font-medium text-muted">
				{label}
			</span>
			<span className="mt-1 block truncate text-lg font-semibold tabular-nums text-fg sm:text-2xl">
				{value}
			</span>
			{(hint || keepHintLine) && (
				// Wraps on a 375 px phone instead of cutting the explanation off
				<span
					className={cn(
						"mt-1 line-clamp-3 text-xs text-muted",
						keepHintLine && "min-h-4",
					)}
				>
					{hint}
				</span>
			)}
		</Tag>
	);
}
