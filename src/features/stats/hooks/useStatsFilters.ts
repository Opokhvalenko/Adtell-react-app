import { useState } from "react";
import { DEFAULT_GROUP_KEYS } from "../types";
import { addDays, utcToday } from "../utils/dates";
import { groupByParam } from "../utils/groupBy";
import { useDebouncedValue } from "./useDebouncedValue";

/** Today and the two days before it, in UTC days like the backend. */
const DEFAULT_RANGE_DAYS = 2;
/** Quick Group by clicks make one request, not one per click (rate limit). */
const GROUP_BY_DEBOUNCE_MS = 400;

/** What the rows are asked by: the range and the grouping. */
export function useStatsFilters() {
	const [to, setTo] = useState(utcToday);
	const [from, setFrom] = useState(() =>
		addDays(utcToday(), -DEFAULT_RANGE_DAYS),
	);
	// Always canonical (`groupByParam`), so equal choices are equal strings for the query key
	const [groupBy, setGroupBy] = useState(() =>
		groupByParam(DEFAULT_GROUP_KEYS),
	);
	return {
		from,
		to,
		/** The pressed buttons; the request follows `appliedGroupBy`. */
		groupBy,
		appliedGroupBy: useDebouncedValue(groupBy, GROUP_BY_DEBOUNCE_MS),
		setFrom,
		setTo,
		setGroupBy,
	};
}
