import { ANALYTICS_STATS, ANALYTICS_STATS_EXPORT } from "@/config/analytics";
import { apiFetch } from "@/lib/http";
import { isRecord } from "@/lib/isRecord";
import {
	BUSY_TEXT,
	HTTP_BAD_REQUEST,
	HTTP_TOO_MANY,
	HTTP_UNAUTHORIZED,
	RequestError,
} from "@/lib/requestError";
import { reportError } from "@/reporting/errors";
import {
	GROUP_KEYS,
	METRIC_KEYS,
	type MetricKey,
	type StatRow,
	type StatsBlock,
	type StatsFilters,
	type StatsTotals,
} from "./types";
import { BLOCK_ROWS } from "./utils/statsBlock";

export interface StatsQuery {
	from: string;
	to: string;
	groupBy: string;
	metrics: MetricKey[];
	filters: StatsFilters;
}

/** A failed stats request; the UI maps the status to its own message, never the server text. */
export class StatsRequestError extends RequestError {
	constructor(status: number) {
		super(status, "Stats");
		this.name = "StatsRequestError";
	}
}

/** Status of an answer that came but was not stats rows. */
const BAD_SHAPE = 0;

const isFiniteNumber = (v: unknown): v is number =>
	typeof v === "number" && Number.isFinite(v);

/** A key the row may lack; when it is there, its value must pass `check`. */
function absentOr(
	row: Record<string, unknown>,
	key: string,
	check: (v: unknown) => boolean,
): boolean {
	return !(key in row) || check(row[key]);
}

/**
 * One row as the backend sends it: group values text or `null` (`cpm` a number), `count`/`wins`
 * numbers, `cpmAvg` a number or `null`. Every requested metric must be there (the backend always
 * sends them, `cpmAvg` as `null` with no wins); a group key may be missing (an event without that
 * field). Other keys are ignored (only the requested columns are read).
 */
function isStatRow(v: unknown, metrics: readonly MetricKey[]): v is StatRow {
	if (!isRecord(v)) return false;
	return (
		metrics.every((key) => key in v) &&
		GROUP_KEYS.every((key) =>
			absentOr(v, key, (x) =>
				key === "cpm"
					? x === null || isFiniteNumber(x)
					: x === null || typeof x === "string",
			),
		) &&
		hasMetricValues(v)
	);
}

/** The metrics that are there hold what a metric can hold. */
function hasMetricValues(v: Record<string, unknown>): boolean {
	return (
		absentOr(v, "count", isFiniteNumber) &&
		absentOr(v, "wins", isFiniteNumber) &&
		absentOr(v, "cpmAvg", (x) => x === null || isFiniteNumber(x))
	);
}

type StatsAnswer = { rows: StatRow[]; totalRows: number; totals: StatsTotals };

/** One bad row fails the whole answer: rows are totals, a dropped one would read as right. */
function isStatsAnswer(
	v: unknown,
	metrics: readonly MetricKey[],
): v is StatsAnswer {
	if (!isRecord(v)) return false;
	const { rows, totalRows, totals } = v;
	return (
		Array.isArray(rows) &&
		rows.every((row) => isStatRow(row, metrics)) &&
		Number.isInteger(totalRows) &&
		Number(totalRows) >= 0 &&
		isRecord(totals) &&
		metrics.every((key) => key in totals) &&
		hasMetricValues(totals)
	);
}

/** The rows stay out of the report; a wrong shape is the same on a retry, so this runs once. */
function badShape(where: string): StatsRequestError {
	reportError(new Error("Stats: answer with an unexpected shape"), { where });
	return new StatsRequestError(BAD_SHAPE);
}

/** One builder of the filters for `/stats` and the export, so both ask for the same rows. */
function statsParams(q: StatsQuery): URLSearchParams {
	const params = new URLSearchParams({
		from: q.from,
		to: q.to,
		groupBy: q.groupBy,
	});
	if (q.metrics.length) params.set("metrics", q.metrics.join(","));
	const { event, adapter, creativeId, cpmMin, cpmMax } = q.filters;
	const filters = { event, adapter, creativeId, cpmMin, cpmMax };
	for (const [key, value] of Object.entries(filters))
		if (value !== undefined) params.set(key, String(value));
	return params;
}

/** Equal for queries that ask for the same rows, so a page or a message can belong to a query. */
export function statsQueryKey(q: StatsQuery): string {
	return statsParams(q).toString();
}

/**
 * One block of rows (`block` counts from 1). Server statistics only. An error is shown as an
 * error: substituting local auction data made a broken backend look like a working one.
 */
export async function fetchStats(
	q: StatsQuery,
	block: number,
): Promise<StatsBlock> {
	const params = statsParams(q);
	params.set("page", String(block));
	params.set("pageSize", String(BLOCK_ROWS));
	const res = await apiFetch(`${ANALYTICS_STATS}?${params.toString()}`);
	if (!res.ok) throw new StatsRequestError(res.status);
	const data: unknown = await res.json().catch(() => null);
	if (!isStatsAnswer(data, q.metrics)) throw badShape("fetchStats");
	const { rows, totalRows, totals } = data;
	const { groupBy, filters } = q;
	return { rows, totalRows, totals, groupBy, filters, block };
}

/** The rows of a range by day, with the range they were asked for. */
export type StatsDays = { from: string; to: string; rows: StatRow[] };

/** The query of the chart: the same dates and filters, always by day with every metric. */
export function daysQuery(
	q: Pick<StatsQuery, "from" | "to" | "filters">,
): StatsQuery {
	return {
		from: q.from,
		to: q.to,
		filters: q.filters,
		groupBy: "day",
		metrics: [...METRIC_KEYS],
	};
}

/**
 * The rows by day, one each. Without `page` the backend answers a plain list of at most 100
 * rows; a range has at most 90 days.
 */
export async function fetchStatsDays(q: StatsQuery): Promise<StatsDays> {
	const res = await apiFetch(`${ANALYTICS_STATS}?${statsQueryKey(q)}`);
	if (!res.ok) throw new StatsRequestError(res.status);
	const rows: unknown = await res.json().catch(() => null);
	if (
		!Array.isArray(rows) ||
		!rows.every((row): row is StatRow => isStatRow(row, q.metrics))
	)
		throw badShape("fetchStatsDays");
	return { from: q.from, to: q.to, rows };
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
	const params = statsParams(q);
	params.set("limit", String(BLOCK_ROWS));
	// A plain timer, not `AbortSignal.timeout`: that is missing before Safari 16, which the
	// es2022 build still reaches. It also covers reading the body, and is cleared after it
	const controller = new AbortController();
	const timer = setTimeout(
		() => controller.abort(new DOMException(TIMEOUT_TEXT, "TimeoutError")),
		EXPORT_TIMEOUT_MS,
	);
	try {
		const res = await apiFetch(
			`${ANALYTICS_STATS_EXPORT}?${params.toString()}`,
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

export const STATS_ERROR_TEXT = {
	session: "Your session has expired. Please sign in again.",
	range: "Check the dates (up to 90 days) and the filters.",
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
