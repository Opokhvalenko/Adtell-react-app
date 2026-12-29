import { formatCount, formatFullCount } from "@/lib/format";
import type { MetricKey } from "../types";

/** Every bidder of the site and our own ad server answer in it; the backend does not convert. */
export const PRICE_CURRENCY = "USD";

export const METRICS: Record<
	MetricKey,
	{
		label: string;
		fmt: (n: number | null | undefined) => string;
		/** For a total in a tile: a phone has no room there for the full number. */
		short: (n: number) => string;
	}
> = {
	count: {
		label: "Events",
		fmt: (n) => formatFullCount(n ?? 0),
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
