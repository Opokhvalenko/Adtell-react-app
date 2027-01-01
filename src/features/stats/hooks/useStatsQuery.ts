import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { retryUnlessClientError } from "@/lib/requestError";
import { fetchStats, type StatsQuery } from "../api";

/**
 * A 4xx (bad range, expired session) or an answer of the wrong shape (status 0) will not
 * succeed on retry; show it at once.
 */
export const shouldRetry = retryUnlessClientError;

type ShownAnswer = {
	data: unknown;
	error: unknown;
	isPlaceholderData: boolean;
};

/** The last answer was an error: data from before it must not come back while other loads. */
export function useAfterError(query: ShownAnswer): boolean {
	const [failed, setFailed] = useState(false);
	if (query.error) {
		if (!failed) setFailed(true);
	} else if (failed && query.data && !query.isPlaceholderData) setFailed(false);
	return failed;
}

/** Where one block of rows is kept; the CSV file takes the first one from there. */
export const statsBlockKey = (q: StatsQuery, block: number) =>
	["stats", q, block] as const;

/** One block of rows. The previous rows stay (`waiting`) until the asked ones come. */
export function useStatsQuery(q: StatsQuery, block: number) {
	const query = useQuery({
		queryKey: statsBlockKey(q, block),
		queryFn: async ({ client }) => {
			const answer = await fetchStats(q, block);
			// Rows disappeared since the other blocks were loaded: they count rows that are gone
			if (answer.rows.length === 0 && answer.totalRows > 0)
				client.removeQueries({
					queryKey: ["stats", q],
					predicate: ({ queryKey }) => queryKey[2] !== block,
				});
			return answer;
		},
		placeholderData: keepPreviousData,
		staleTime: 30_000,
		retry: shouldRetry,
	});
	const waiting = query.isPlaceholderData;
	const failed = useAfterError(query);

	// The step back from a page that is gone: its empty block is not «No data»
	const isEmptyBlock =
		query.data?.rows.length === 0 && query.data.totalRows > 0;
	const hidden = waiting && (failed || isEmptyBlock);

	return {
		data: hidden ? undefined : query.data,
		/** The rows, if any, belong to an earlier request. */
		waiting,
		isLoading: query.isLoading || hidden,
		error: query.error,
		isFetching: query.isFetching,
		isPaused: query.isPaused,
		refetch: query.refetch,
	};
}
