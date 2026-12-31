import { statsParams } from "../api";
import { LABELLED_ADAPTERS, LABELLED_EVENTS } from "../constants/eventNames";
import {
	DEFAULT_GROUP_KEYS,
	METRIC_KEYS,
	type MetricKey,
	type StatsFilters,
} from "../types";
import { readCpmRange } from "./cpmFilter";
import { addDays, firstFullDataDay, isRealDay, utcToday } from "./dates";
import { groupByParam, knownGroupKeys } from "./groupBy";

/** Everything the reader chose on Statistics. The page's address keeps it under the API's names. */
export type StatsView = {
	from: string;
	to: string;
	/** Always canonical (`groupByParam`), so equal choices are equal strings. */
	groupBy: string;
	/** The columns shown, in `METRIC_KEYS` order; may be none. */
	metrics: MetricKey[];
	filters: StatsFilters;
};

/** Today and the two days before it, in UTC days like the backend. */
const START_RANGE_DAYS = 2;
/** The days the backend accepts, and the longest range of them, both ends counted. */
const FIRST_DAY = "1970-01-01";
const LAST_DAY = "2106-02-06";
const MAX_RANGE_DAYS = 90;
/** The longest creative ID the backend stores, in whole characters: an emoji is one, not two. */
export const MAX_CREATIVE_ID_CHARS = 128;

/** What plain `/stats` shows. */
function startView(): StatsView {
	const to = utcToday();
	return {
		from: addDays(to, -START_RANGE_DAYS),
		to,
		groupBy: groupByParam(DEFAULT_GROUP_KEYS),
		metrics: [...METRIC_KEYS],
		filters: {},
	};
}

/** A day the backend takes, else the start one. */
function readDay(text: string | null, start: string): string {
	const usable =
		text !== null && isRealDay(text) && text >= FIRST_DAY && text <= LAST_DAY;
	return usable ? text : start;
}

function readRange(
	params: URLSearchParams,
	start: StatsView,
): Pick<StatsView, "from" | "to"> {
	const from = readDay(params.get("from"), start.from);
	const to = readDay(params.get("to"), start.to);
	// `YYYY-MM-DD` strings compare as dates
	const usable = from <= to && to <= addDays(from, MAX_RANGE_DAYS - 1);
	return usable ? { from, to } : { from: start.from, to: start.to };
}

/** `metrics=` with nothing after it is a choice too: every column is off. */
function readMetrics(text: string | null): MetricKey[] {
	if (text === "") return [];
	const asked = text?.split(",") ?? [];
	const known = METRIC_KEYS.filter((key) => asked.includes(key));
	return known.length > 0 ? known : [...METRIC_KEYS];
}

function readCreativeId(text: string | null): string | undefined {
	const id = text?.trim();
	return id && Array.from(id).length <= MAX_CREATIVE_ID_CHARS ? id : undefined;
}

/** A wrong price is left out and the right one stays; «from» above «to» leaves out both. */
function readCpm(
	params: URLSearchParams,
): Pick<StatsFilters, "cpmMin" | "cpmMax"> {
	const from = params.get("cpmMin") ?? "";
	const to = params.get("cpmMax") ?? "";
	const range = readCpmRange(from, to);
	if ("filter" in range) return range.filter;
	const rest = readCpmRange(
		range.wrong.includes("from") ? "" : from,
		range.wrong.includes("to") ? "" : to,
	);
	return "filter" in rest ? rest.filter : {};
}

const knownValue = (names: readonly string[], value: string | null) =>
	value !== null && names.includes(value) ? value : undefined;

/** The view an address asks for. What cannot be true is ignored, and the rest still works. */
export function readStatsView(search: string): StatsView {
	const params = new URLSearchParams(search);
	const start = startView();
	const groupKeys = knownGroupKeys(params.get("groupBy") ?? "");
	return {
		...readRange(params, start),
		groupBy: groupKeys.length > 0 ? groupByParam(groupKeys) : start.groupBy,
		metrics: readMetrics(params.get("metrics")),
		filters: {
			event: knownValue(LABELLED_EVENTS, params.get("event")),
			adapter: knownValue(LABELLED_ADAPTERS, params.get("adapter")),
			creativeId: readCreativeId(params.get("creativeId")),
			...readCpm(params),
		},
	};
}

function toText(view: StatsView): string {
	const params = statsParams(view);
	// The start columns are not named; with every column off the empty name says so
	if (view.metrics.length === METRIC_KEYS.length) params.delete("metrics");
	if (view.metrics.length === 0) params.set("metrics", "");
	return params.toString();
}

/**
 * The query text of a view; none for the start one. Any other view names its dates and grouping
 * too, so a sent link shows the same days tomorrow. Equal views give equal text.
 */
export function statsViewSearch(view: StatsView): string {
	const text = toText(view);
	return text === toText(startView()) ? "" : `?${text}`;
}

/** The query text for one ad over every day that still has all its events. */
export function adStatsSearch(creativeId: string): string {
	return statsViewSearch({
		...startView(),
		from: firstFullDataDay(),
		filters: { creativeId },
	});
}
