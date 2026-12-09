import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { retryUnlessClientError } from "@/lib/requestError";
import { type AudienceSummary, fetchAudienceSummary } from "./api";

/** The backend caches the totals for a minute, so asking more often shows nothing new. */
const SUMMARY_STALE_MS = 60_000;

export function useAudienceSummary(): UseQueryResult<AudienceSummary> {
	return useQuery<AudienceSummary>({
		queryKey: ["audience-summary"],
		queryFn: fetchAudienceSummary,
		staleTime: SUMMARY_STALE_MS,
		retry: retryUnlessClientError,
	});
}
