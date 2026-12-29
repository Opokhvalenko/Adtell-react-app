import { STAT_TILE_FRAME, StatTileText } from "@/components/ui/StatTile";
import { cn } from "@/lib/cn";
import { METRIC_KEYS, type MetricKey, type StatsTotals } from "../types";

export const TILE_TEXT = {
	group: "Metrics in the table",
	shown: "In table",
	hidden: "Hidden",
	noEvents: "No events in this range",
	/** The chart and the table below say why in full. */
	deleted: "Already deleted",
	noWins: "No wins yet",
} as const;

/** Why a tile shows 0 or —, so an empty range does not read as an error. */
export function emptyHint(
	key: MetricKey,
	summary: StatsTotals,
	allDeleted = false,
): string | null {
	if (summary.count === 0)
		return allDeleted ? TILE_TEXT.deleted : TILE_TEXT.noEvents;
	if (key !== "count" && summary.wins === 0) return TILE_TEXT.noWins;
	return null;
}

type Props = {
	meta: Record<
		MetricKey,
		{ label: string; fmt: (n: number | null | undefined) => string }
	>;
	summary: StatsTotals;
	selected: MetricKey[];
	toggle: (m: MetricKey) => void;
	isLoading?: boolean;
	/** A failed request has no totals: dashes, not «No events» */
	isError?: boolean;
	/** The whole range is older than the events the backend keeps. */
	allDeleted?: boolean;
};

/** Totals for the range (always shown); each tile is also the switch for its table column (Plausible-style). */
export function MetricTiles({
	meta,
	summary,
	selected,
	toggle,
	isLoading,
	isError,
	allDeleted,
}: Props) {
	return (
		<fieldset className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">
			<legend className="sr-only">{TILE_TEXT.group}</legend>
			{METRIC_KEYS.map((key) => {
				const active = selected.includes(key);
				const value = summary[key];
				const unknown = isLoading || isError;
				const hint = unknown ? null : emptyHint(key, summary, allDeleted);
				return (
					<button
						key={key}
						type="button"
						aria-pressed={active}
						onClick={() => toggle(key)}
						className={cn(
							STAT_TILE_FRAME,
							"transition-colors duration-150",
							"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-page",
							active
								? "border-accent bg-surface"
								: "border-border bg-surface-2/50 hover:bg-surface",
						)}
					>
						<StatTileText
							label={meta[key].label}
							value={unknown || value == null ? "—" : meta[key].fmt(value)}
							hint={hint}
						/>
						{/* The state is already in aria-pressed; this line is for sighted users */}
						<span
							aria-hidden="true"
							className="mt-1 flex items-center gap-1.5 text-xs text-muted"
						>
							<span
								aria-hidden="true"
								className={[
									"size-1.5 shrink-0 rounded-full",
									active ? "bg-accent" : "bg-border",
								].join(" ")}
							/>
							<span className="truncate">
								{active ? TILE_TEXT.shown : TILE_TEXT.hidden}
							</span>
						</span>
					</button>
				);
			})}
		</fieldset>
	);
}

export default MetricTiles;
