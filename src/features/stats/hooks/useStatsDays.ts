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
 * The chart's rows and its drawing code as one answer, so both have one loading state and one
 * «Try again». The previous days stay (`waiting`) until the asked ones come.
 */
export function useStatsDays(q: StatsQuery) {
	const days = useQuery<StatsDays, Error>({
		queryKey: ["stats-days", statsQueryKey(q)],
		queryFn: () => fetchStatsDays(q),
		placeholderData: keepPreviousData,
		staleTime: 30_000,
		retry: shouldRetry,
	});
	const hasRows = (days.data?.rows.length ?? 0) > 0;
	const bars = useQuery({
		queryKey: ["stats-day-bars"],
		queryFn: loadBars,
		enabled: hasRows,
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
	});

	const waiting = days.isPlaceholderData;
	const failed = useAfterError(days);
	const hidden = waiting && failed;
	const ready =
		days.data !== undefined && !hidden && (!hasRows || bars.data !== undefined);
	const error = days.error ?? (hasRows ? bars.error : null);
	return {
		data: ready ? days.data : undefined,
		DayBars: bars.data?.DayBars,
		waiting,
		error,
		/** The numbers came, but not the code that draws them. */
		notDrawn: hasRows && !days.error && bars.isError,
		isPending: !ready && error === null,
		refetch: () => (days.error ? days.refetch() : bars.refetch()),
	};
}
