import { StatTile } from "@/components/ui/StatTile";
import { METRICS, REVENUE, REVENUE_KEY } from "../constants/metrics";
import {
	countFilters,
	METRIC_KEYS,
	type MetricKey,
	type StatsFilters,
	type StatsTotals,
} from "../types";
import type { AuctionTotal } from "../utils/auctions";
import { revenueOf } from "../utils/revenue";
import { FILTER_TEXT } from "./filterText";
import { TILE_TEXT } from "./tileText";

/** «Events» is a column of the table only: page views and technical events are in it too. */
const TILE_KEYS = METRIC_KEYS.filter((key) => key !== "count");

type TileKey = Exclude<MetricKey, "count"> | typeof REVENUE_KEY;

type Range = {
	filters: StatsFilters;
	/** The whole range is older than the events the backend keeps. */
	allDeleted: boolean;
};

function bidsHint({ bids, wins = 0 }: StatsTotals): string | null {
	if (bids === null) return TILE_TEXT.noEventFilter;
	if (bids === undefined) return null;
	if (bids < wins) return TILE_TEXT.bidsLost;
	return bids === 0 ? TILE_TEXT.noBids : null;
}

/** No events at all: the one reason for every tile. */
function noEventsHint(
	totals: StatsTotals,
	{ filters, allDeleted }: Range,
): string | null {
	if (totals.count !== 0) return null;
	if (allDeleted) return TILE_TEXT.deleted;
	return countFilters(filters) > 0 ? FILTER_TEXT.noMatch : TILE_TEXT.noEvents;
}

/** Why a tile shows 0 or —, so an empty range does not read as an error. */
export function tileHint(
	key: TileKey,
	totals: StatsTotals,
	range: Range,
): string | null {
	const noEvents = noEventsHint(totals, range);
	if (noEvents) return noEvents;
	if (key === "bids") return bidsHint(totals);
	return totals.wins === 0 ? TILE_TEXT.noWins : null;
}

type Props = Range & {
	/** Missing while the numbers load and after a failed request: dashes, not «No events». */
	totals: StatsTotals | undefined;
	auctions: AuctionTotal;
};

/** The five totals of the range; three in a line and two under them between a phone and a laptop. */
const GRID =
	"grid grid-cols-2 gap-2 max-sm:*:last:col-span-2 sm:gap-3 sm:max-lg:grid-cols-6 sm:max-lg:*:col-span-2 sm:max-lg:*:nth-[n+4]:col-span-3 lg:grid-cols-5";

export function MetricTiles({ totals, auctions, ...range }: Props) {
	const hintOf = (key: TileKey) => totals && tileHint(key, totals, range);
	const auctionsHint =
		(totals && noEventsHint(totals, range)) ??
		auctions.hint ??
		(auctions.value === 0 ? TILE_TEXT.noAuctions : null);
	const revenue = totals ? revenueOf(totals) : null;
	return (
		<ul aria-label={TILE_TEXT.list} className={GRID}>
			<StatTile
				as="li"
				label={TILE_TEXT.auctions}
				value={
					auctions.value === null ? "—" : METRICS.count.short(auctions.value)
				}
				hint={auctionsHint}
				keepHintLine
			/>
			{TILE_KEYS.map((key) => {
				const value = totals?.[key];
				return (
					<StatTile
						as="li"
						key={key}
						label={METRICS[key].label}
						value={value == null ? "—" : METRICS[key].short(value)}
						hint={hintOf(key)}
						keepHintLine
					/>
				);
			})}
			<StatTile
				as="li"
				label={REVENUE.label}
				value={revenue === null ? "—" : REVENUE.short(revenue)}
				hint={hintOf(REVENUE_KEY)}
				keepHintLine
			/>
		</ul>
	);
}
