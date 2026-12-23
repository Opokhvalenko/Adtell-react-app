import { useQuery } from "@tanstack/react-query";
import { fetchFeed, isMalformedResponse } from "@/lib/api";
import { DEFAULT_RETRIES, DEFAULT_STALE_MS } from "@/lib/query";
import type { FeedResponse } from "@/types/feed";

/** A feed of the wrong shape comes back the same, so it is asked once; other failures as the app's default. */
function shouldRetryFeed(failures: number, error: Error): boolean {
	return !isMalformedResponse(error) && failures < DEFAULT_RETRIES;
}

export function useFeed() {
	const query = useQuery<FeedResponse, Error>({
		queryKey: ["feed"],
		queryFn: fetchFeed,
		staleTime: DEFAULT_STALE_MS,
		retry: shouldRetryFeed,
	});

	return {
		...query,
		items: query.data?.items ?? [],
		title: query.data?.title ?? null,
		cursor: query.data?.cursor ?? null,
	};
}
