import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { fetchFeed, isMalformedResponse } from "@/lib/api";
import { DEFAULT_RETRIES, DEFAULT_STALE_MS } from "@/lib/query";
import type { FeedResponse } from "@/types/feed";
import { leadFirst } from "./leadFirst";

const FEED_KEY = ["feed"];

/** A feed of the wrong shape comes back the same, so it is asked once; other failures as the app's default. */
function shouldRetryFeed(failures: number, error: Error): boolean {
	return !isMalformedResponse(error) && failures < DEFAULT_RETRIES;
}

type Options = {
	/**
	 * False on a story page: a feed already loaded stays as it is there. A refresh, good or failed,
	 * would change the feed's height unseen, and «Back» would land on another place.
	 */
	readonly refresh?: boolean;
};

export function useFeed({ refresh = true }: Options = {}) {
	const query = useQuery<FeedResponse, Error>({
		queryKey: FEED_KEY,
		queryFn: fetchFeed,
		// Here, not in the feed: «Next stories» of a story goes on in the order the reader saw
		select: leadFirst,
		// "static" also stops the request when the network comes back, so only once there is a feed
		staleTime: ({ state }) =>
			refresh || state.data === undefined ? DEFAULT_STALE_MS : "static",
		retry: shouldRetryFeed,
	});

	const client = useQueryClient();
	useEffect(() => {
		// The feed may have started a refresh just before it was left: that one is dropped, and the
		// feed asks again when the reader is back. A first load goes on
		if (!refresh && client.getQueryData(FEED_KEY) !== undefined) {
			void client.cancelQueries({ queryKey: FEED_KEY });
		}
	}, [client, refresh]);

	return {
		...query,
		items: query.data?.items ?? [],
		title: query.data?.title ?? null,
		cursor: query.data?.cursor ?? null,
	};
}
