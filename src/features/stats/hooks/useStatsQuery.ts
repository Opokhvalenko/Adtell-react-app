import { useQuery } from "@tanstack/react-query";
import { retryUnlessClientError } from "@/lib/requestError";
import { fetchStats, type StatsQuery } from "../api";
import type { StatRow } from "../types";

/**
 * A 4xx (bad range, expired session) or an answer of the wrong shape (status 0) will not
 * succeed on retry; show it at once.
 */
export const shouldRetry = retryUnlessClientError;

export function useStatsQuery(q: StatsQuery) {
	return useQuery<StatRow[]>({
		queryKey: ["stats", q],
		queryFn: () => fetchStats(q),
		staleTime: 30_000,
		retry: shouldRetry,
	});
}
