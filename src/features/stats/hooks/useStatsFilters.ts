import { useMemo, useState } from "react";
import { DEFAULT_GROUP_KEYS, type StatsFilters } from "../types";
import { addDays, utcToday } from "../utils/dates";
import { groupByParam } from "../utils/groupBy";
import { useDebouncedValue } from "./useDebouncedValue";

/** Today and the two days before it, in UTC days like the backend. */
const DEFAULT_RANGE_DAYS = 2;
/** Quick Group by clicks and filter choices make one request, not one each (rate limit). */
const CHOICE_DEBOUNCE_MS = 400;

/** What the rows are asked by: the range, the grouping and the filters by value. */
export function useStatsFilters() {
	const [to, setTo] = useState(utcToday);
	const [from, setFrom] = useState(() =>
		addDays(utcToday(), -DEFAULT_RANGE_DAYS),
	);
	// Always canonical (`groupByParam`), so equal choices are equal strings for the query key
	const [groupBy, setGroupBy] = useState(() =>
		groupByParam(DEFAULT_GROUP_KEYS),
	);
	const [filters, setFilters] = useState<StatsFilters>({});
	const choice = useMemo(() => ({ groupBy, filters }), [groupBy, filters]);
	return {
		from,
		to,
		/** The choices on screen; the request follows `applied`. */
		groupBy,
		filters,
		applied: useDebouncedValue(choice, CHOICE_DEBOUNCE_MS),
		setFrom,
		setTo,
		setGroupBy,
		changeFilters(changed: StatsFilters): void {
			setFilters((previous) => ({ ...previous, ...changed }));
		},
	};
}
