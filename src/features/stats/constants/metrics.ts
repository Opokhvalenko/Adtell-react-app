import { formatFullCount } from "@/lib/format";
import type { MetricKey } from "../types";

export const METRICS: Record<
	MetricKey,
	{ label: string; fmt: (n: number | null | undefined) => string }
> = {
	count: { label: "Events", fmt: (n) => formatFullCount(n ?? 0) },
	wins: { label: "Wins", fmt: (n) => formatFullCount(n ?? 0) },
	cpmAvg: { label: "eCPM avg", fmt: (n) => (n == null ? "—" : n.toFixed(2)) },
};
