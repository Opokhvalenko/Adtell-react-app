import { ANALYTICS_STATS, ANALYTICS_STATS_EXPORT } from "@/config/analytics";
import { apiFetch } from "@/lib/http";
import { BUSY_TEXT, HTTP_TOO_MANY, RequestError } from "@/lib/requestError";
import type { MetricKey, StatRow } from "./types";

export interface StatsQuery {
	from: string;
	to: string;
	groupBy: string;
	metrics: MetricKey[];
}

/** A failed stats request; the UI maps the status to its own message, never the server text. */
export class StatsRequestError extends RequestError {
	constructor(status: number) {
		super(status, "Stats");
		this.name = "StatsRequestError";
	}
}

function isStatRowArray(v: unknown): v is StatRow[] {
	return Array.isArray(v) && v.every((x) => !!x && typeof x === "object");
}

/**
 * Rows the backend answers at most for one query (its default for `/stats` and the export).
 * Sent by both, so the table and the file are the same rows and the notice names this number.
 */
export const STATS_ROW_LIMIT = 100;

/**
 * One builder for `/stats` and the export, in one order (`from, to, groupBy, metrics, limit`),
 * so the same filters make the same request.
 */
export function statsParams(q: StatsQuery): URLSearchParams {
	const params = new URLSearchParams({
		from: q.from,
		to: q.to,
		groupBy: q.groupBy,
	});
	if (q.metrics.length) params.set("metrics", q.metrics.join(","));
	params.set("limit", String(STATS_ROW_LIMIT));
	return params;
}

/**
 * Server statistics only. An error is shown as an error: substituting local auction data made
 * a broken backend look like a working one.
 */
export async function fetchStats(q: StatsQuery): Promise<StatRow[]> {
	const res = await apiFetch(`${ANALYTICS_STATS}?${statsParams(q).toString()}`);
	if (!res.ok) throw new StatsRequestError(res.status);
	const data: unknown = await res.json();
	return isStatRowArray(data) ? data : [];
}

/** `true` when the backend answered `limit` rows: there may be more (not certain). */
export const ROW_LIMIT_HEADER = "x-row-limit-reached";
/** Longer than a Render cold start; a stuck export then fails instead of keeping the button busy. */
export const EXPORT_TIMEOUT_MS = 60_000;
const CSV_TYPE = "text/csv";
/** Not an HTTP status: the answer came but was not the file (shown as unavailable). */
const NOT_A_FILE = 0;
/** The abort reason's message; never shown (the notice says «unavailable»). */
const TIMEOUT_TEXT = "The stats export timed out.";

export type StatsExport = { blob: Blob; rowLimitReached: boolean };

/**
 * The stats query as the backend's CSV file. The body is kept as bytes (`blob()`): `text()`
 * would decode it and drop the BOM Excel needs for Cyrillic. Anything but a CSV answer (an HTML
 * page if the route ever disappeared) is a failure, never a saved file.
 */
export async function fetchStatsExport(q: StatsQuery): Promise<StatsExport> {
	// A plain timer, not `AbortSignal.timeout`: that is missing before Safari 16, which the
	// es2022 build still reaches. It also covers reading the body, and is cleared after it
	const controller = new AbortController();
	const timer = setTimeout(
		() => controller.abort(new DOMException(TIMEOUT_TEXT, "TimeoutError")),
		EXPORT_TIMEOUT_MS,
	);
	try {
		const res = await apiFetch(
			`${ANALYTICS_STATS_EXPORT}?${statsParams(q).toString()}`,
			{ signal: controller.signal },
		);
		if (!res.ok) throw new StatsRequestError(res.status);
		const type = res.headers.get("content-type")?.toLowerCase() ?? "";
		if (!type.startsWith(CSV_TYPE)) throw new StatsRequestError(NOT_A_FILE);
		return {
			blob: await res.blob(),
			rowLimitReached:
				res.headers.get(ROW_LIMIT_HEADER)?.toLowerCase() === "true",
		};
	} finally {
		clearTimeout(timer);
	}
}

/** The file name: the pressed query's dates, the same scheme as the backend's. */
export function statsFileName(q: Pick<StatsQuery, "from" | "to">): string {
	return `stats_${q.from}_${q.to}.csv`;
}

const HTTP_UNAUTHORIZED = 401;
const HTTP_BAD_REQUEST = 400;

export const STATS_ERROR_TEXT = {
	session: "Your session has expired. Please sign in again.",
	range: "Choose a valid date range of up to 90 days.",
	busy: BUSY_TEXT,
	unavailable: "Statistics are temporarily unavailable.",
} as const;

export function statsErrorMessage(error: unknown): string {
	const status = error instanceof StatsRequestError ? error.status : 0;
	if (status === HTTP_UNAUTHORIZED) return STATS_ERROR_TEXT.session;
	if (status === HTTP_BAD_REQUEST) return STATS_ERROR_TEXT.range;
	if (status === HTTP_TOO_MANY) return STATS_ERROR_TEXT.busy;
	return STATS_ERROR_TEXT.unavailable;
}
