import { METRIC_KEYS, type MetricKey } from "../types";
import type { StatsSummary } from "../utils/summary";

export const TILE_TEXT = {
	group: "Metrics in the table",
	shown: "In table",
	hidden: "Hidden",
	noEvents: "No events in this range",
	noWins: "No wins yet",
} as const;

/** Why a tile shows 0 or —, so an empty range does not read as an error. */
export function emptyHint(
	key: MetricKey,
	summary: StatsSummary,
): string | null {
	if (summary.count === 0) return TILE_TEXT.noEvents;
	if (key !== "count" && summary.wins === 0) return TILE_TEXT.noWins;
	return null;
}

type Props = {
	meta: Record<
		MetricKey,
		{ label: string; fmt: (n: number | null | undefined) => string }
	>;
	summary: StatsSummary;
	selected: MetricKey[];
	toggle: (m: MetricKey) => void;
	isLoading?: boolean;
	/** A failed request has no totals: dashes, not «No events» */
	isError?: boolean;
};

/** Totals for the range (always shown); each tile is also the switch for its table column (Plausible-style). */
export function MetricTiles({
	meta,
	summary,
	selected,
	toggle,
	isLoading,
	isError,
}: Props) {
	return (
		<fieldset className="grid min-w-0 grid-cols-3 gap-2 sm:gap-3">
			<legend className="sr-only">{TILE_TEXT.group}</legend>
			{METRIC_KEYS.map((key) => {
				const active = selected.includes(key);
				const value = summary[key];
				const unknown = isLoading || isError;
				const hint = unknown ? null : emptyHint(key, summary);
				return (
					<button
						key={key}
						type="button"
						aria-pressed={active}
						onClick={() => toggle(key)}
						className={[
							"min-w-0 rounded-card border p-3 text-left transition-colors duration-150 sm:p-4",
							"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-page",
							active
								? "border-accent bg-surface"
								: "border-border bg-surface-2/50 hover:bg-surface",
						].join(" ")}
					>
						<span className="block truncate text-xs font-medium text-muted">
							{meta[key].label}
						</span>
						<span className="mt-1 block truncate text-lg font-semibold tabular-nums text-fg sm:text-2xl">
							{unknown || value === null ? "—" : meta[key].fmt(value)}
						</span>
						{hint && (
							// Wraps on a 375 px phone instead of cutting the explanation off
							<span className="mt-1 line-clamp-2 text-xs text-muted">
								{hint}
							</span>
						)}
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
