import { Check } from "lucide-react";
import {
	STAT_TILE_FRAME,
	StatTile,
	StatTileText,
} from "@/components/ui/StatTile";
import { cn } from "@/lib/cn";
import { REVENUE, REVENUE_KEY } from "../constants/metrics";
import { METRIC_KEYS, type MetricKey, type StatsTotals } from "../types";
import { revenueOf } from "../utils/revenue";
import { FILTER_TEXT } from "./filterText";

export const TILE_TEXT = {
	group: "Metrics in the table",
	shown: "Shown in table",
	hidden: "Not in table",
	/** Revenue cannot be switched off. */
	always: "Always in table",
	noEvents: "No events in this range",
	/** The chart and the table below say why in full. */
	deleted: "Already deleted",
	noWins: "No wins yet",
} as const;

/** Why a tile shows 0 or —, so an empty range does not read as an error. */
export function emptyHint(
	key: MetricKey | typeof REVENUE_KEY,
	summary: StatsTotals,
	{ allDeleted = false, filtered = false } = {},
): string | null {
	if (summary.count === 0) {
		if (allDeleted) return TILE_TEXT.deleted;
		return filtered ? FILTER_TEXT.noMatch : TILE_TEXT.noEvents;
	}
	if (key !== "count" && summary.wins === 0) return TILE_TEXT.noWins;
	return null;
}

type Props = {
	meta: Record<MetricKey, { label: string; short: (n: number) => string }>;
	summary: StatsTotals;
	selected: MetricKey[];
	toggle: (m: MetricKey) => void;
	isLoading?: boolean;
	/** A failed request has no totals: dashes, not «No events» */
	isError?: boolean;
	/** The whole range is older than the events the backend keeps. */
	allDeleted?: boolean;
	/** The totals are of some of the events only. */
	filtered?: boolean;
};

/** Totals for the range; each tile but the revenue is also the switch for its table column (Plausible-style). */
export function MetricTiles({
	meta,
	summary,
	selected,
	toggle,
	isLoading,
	isError,
	allDeleted,
	filtered,
}: Props) {
	const unknown = isLoading || isError;
	const hintOf = (key: Parameters<typeof emptyHint>[0]) =>
		unknown ? null : emptyHint(key, summary, { allDeleted, filtered });
	const revenue = unknown ? null : revenueOf(summary);
	return (
		<fieldset className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
			<legend className="sr-only">{TILE_TEXT.group}</legend>
			{METRIC_KEYS.map((key) => {
				const active = selected.includes(key);
				const value = summary[key];
				return (
					<button
						key={key}
						type="button"
						aria-pressed={active}
						onClick={() => toggle(key)}
						className={cn(
							STAT_TILE_FRAME,
							"border-border transition-colors duration-150",
							"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-page",
							active ? "bg-surface" : "bg-surface-2/50 hover:bg-surface",
						)}
					>
						<StatTileText
							label={meta[key].label}
							value={unknown || value == null ? "—" : meta[key].short(value)}
							hint={hintOf(key)}
						/>
						{/* The state is already in aria-pressed; this line is for sighted users */}
						<span aria-hidden="true" className="mt-1 block text-xs text-muted">
							{active && <Check className="mr-1 inline size-3.5" />}
							{active ? TILE_TEXT.shown : TILE_TEXT.hidden}
						</span>
					</button>
				);
			})}
			<StatTile
				label={REVENUE.label}
				value={revenue === null ? "—" : REVENUE.short(revenue)}
				hint={hintOf(REVENUE_KEY)}
			>
				<span className="mt-1 block text-xs text-muted">
					{TILE_TEXT.always}
				</span>
			</StatTile>
		</fieldset>
	);
}

export default MetricTiles;
