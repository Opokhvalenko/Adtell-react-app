import { formatCount, formatFullCount } from "@/lib/format";
import type { MetricKey } from "../types";

/** Every bidder of the site and our own ad server answer in it; the backend does not convert. */
export const PRICE_CURRENCY = "USD";

type Metric = {
	label: string;
	fmt: (n: number | null | undefined) => string;
	/** For a total in a tile: a phone has no room there for the full number. */
	short: (n: number) => string;
};

export const METRICS: Record<MetricKey, Metric> = {
	count: {
		label: "Events",
		fmt: (n) => formatFullCount(n ?? 0),
		short: formatCount,
	},
	bids: {
		label: "Bids",
		fmt: (n) => (n == null ? "—" : formatFullCount(n)),
		short: formatCount,
	},
	wins: {
		label: "Wins",
		fmt: (n) => formatFullCount(n ?? 0),
		short: formatCount,
	},
	cpmAvg: {
		label: `eCPM, ${PRICE_CURRENCY}`,
		fmt: (n) => (n == null ? "—" : n.toFixed(2)),
		short: (n) => n.toFixed(2),
	},
};

/** One win at a CPM of 1.00 is 0.001. */
const REVENUE_DECIMALS = 3;
const REVENUE_FORMAT = new Intl.NumberFormat("en-US", {
	minimumFractionDigits: REVENUE_DECIMALS,
	maximumFractionDigits: REVENUE_DECIMALS,
});

/** From here a tile shows whole dollars: with thousandths the number is cut off on a narrow phone. */
const WHOLE_REVENUE_FROM = 10_000;

/** Counted here from the wins and their price, so it is not a `MetricKey`: the backend has no such name. */
export const REVENUE_KEY = "revenue";
export const REVENUE: Metric = {
	label: `Revenue, ${PRICE_CURRENCY}`,
	fmt: (n) => (n == null ? "—" : REVENUE_FORMAT.format(n)),
	short: (n) =>
		n < WHOLE_REVENUE_FROM
			? REVENUE_FORMAT.format(n)
			: formatCount(Math.round(n)),
};
