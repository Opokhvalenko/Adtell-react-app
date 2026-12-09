import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** The tile frame; a clickable tile (Stats) adds its own state colours and focus ring. */
export const STAT_TILE_FRAME =
	"min-w-0 rounded-card border p-3 text-left sm:p-4";

/** The frame colours of a tile that only shows a number. */
const READ_ONLY = "border-border bg-surface";

type StatTileTextProps = {
	label: string;
	/** The number as text, or a placeholder while it loads */
	value: ReactNode;
	/** Why the value is 0 or a dash, so an empty range does not read as an error */
	hint?: string | null;
};

/** Label, number and hint: the inside of every number tile (Stats switches, Advertise audience). */
export function StatTileText({ label, value, hint }: StatTileTextProps) {
	return (
		<>
			<span className="block truncate text-xs font-medium text-muted">
				{label}
			</span>
			<span className="mt-1 block truncate text-lg font-semibold tabular-nums text-fg sm:text-2xl">
				{value}
			</span>
			{hint && (
				// Wraps on a 375 px phone instead of cutting the explanation off
				<span className="mt-1 line-clamp-2 text-xs text-muted">{hint}</span>
			)}
		</>
	);
}

type StatTileProps = StatTileTextProps & {
	/** `li` when the tiles form a list */
	as?: "div" | "li";
	children?: ReactNode;
};

/** A number tile that is not a control. */
export function StatTile({
	as: Tag = "div",
	children,
	...text
}: StatTileProps) {
	return (
		<Tag className={cn(STAT_TILE_FRAME, READ_ONLY)}>
			<StatTileText {...text} />
			{children}
		</Tag>
	);
}
