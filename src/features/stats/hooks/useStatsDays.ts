import { keepPreviousData, useQuery } from "@tanstack/react-query";
import {
	fetchStatsDays,
	type StatsDays,
	type StatsQuery,
	statsQueryKey,
} from "../api";
import { shouldRetry, useAfterError } from "./useStatsQuery";

/** Recharts, loaded only once there is something to draw, so the page never waits for it. */
const loadBars = () => import("../components/DayBars");

/**
 * The rows by day and event. The chart and the auctions card both ask here: equal queries are one
 * request.
 */
export function useDaysAnswer(q: StatsQuery) {
	const days = useQuery<StatsDays, Error>({
		queryKey: ["stats-days", statsQueryKey(q)],
		queryFn: () => fetchStatsDays(q),
		placeholderData: keepPreviousData,
		staleTime: 30_000,
		retry: shouldRetry,
	});
	const waiting = days.isPlaceholderData;
	const failed = useAfterError(days);
	return { days, waiting, answer: waiting && failed ? undefined : days.data };
}

/**
 * The chart's rows and its drawing code as one answer, so both have one loading state and one
 * «Try again». The previous days stay (`waiting`) until the asked ones come.
 */
export function useStatsDays(q: StatsQuery) {
	const { days, waiting, answer } = useDaysAnswer(q);
	const hasRows = (days.data?.rows.length ?? 0) > 0;
	const bars = useQuery({
		queryKey: ["stats-day-bars"],
		queryFn: loadBars,
		enabled: hasRows,
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	});

	const ready = answer !== undefined && (!hasRows || bars.data !== undefined);
	const error = days.error ?? (hasRows ? bars.error : null);
	return {
		data: ready ? answer : undefined,
		DayBars: bars.data?.DayBars,
		waiting,
		error,
		/** The numbers came, but not the code that draws them. */
		notDrawn: hasRows && !days.error && bars.isError,
		isPaused: days.isPaused || bars.isPaused,
		isPending: !ready && error === null,
		refetch: () => (days.error ? days.refetch() : bars.refetch()),
	};
}
