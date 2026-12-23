import { QueryClient, type QueryKey } from "@tanstack/react-query";

/** How long fetched data counts as fresh, unless a query says otherwise. */
export const DEFAULT_STALE_MS = 60_000;
/** One more try for a failing request, unless a query has its own rule. */
export const DEFAULT_RETRIES = 1;

export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			staleTime: DEFAULT_STALE_MS,
			gcTime: 5 * 60_000,
			refetchOnWindowFocus: false,
			retry: DEFAULT_RETRIES,
		},
	},
});

/** First part of every key whose data belongs to the signed-in account. */
const USER_SCOPE = "user";

/**
 * Key for data that belongs to one account. The user id is part of the key, so a list cached
 * for one account is never served to the next one signing in on the same tab.
 */
export function userQueryKey(
	userId: string,
	...parts: readonly unknown[]
): QueryKey {
	return [USER_SCOPE, userId, ...parts];
}

/** Drops every account's cached data; call when the signed-in user changes or signs out. */
export function forgetUserQueries(): void {
	const filters = { queryKey: [USER_SCOPE] };
	// A request still on its way for the old account must not land after the reset
	void queryClient.cancelQueries(filters);
	queryClient.removeQueries(filters);
}

/**
 * Writes the server's answer into a cached list. A reload still running would overwrite it, so it
 * is cancelled and asked again; `reload` asks again in any case. One reload at most.
 */
export async function writeQueryList<T>(
	client: QueryClient,
	key: QueryKey,
	update: (items: T[]) => T[],
	reload = false,
): Promise<void> {
	const wasFetching = client.isFetching({ queryKey: key }) > 0;
	await client.cancelQueries({ queryKey: key });
	// No list (the account changed meanwhile): nothing is written, nothing is created
	client.setQueryData<T[]>(key, (items) => items && update(items));
	if (reload || wasFetching) {
		void client.invalidateQueries({ queryKey: key });
	}
}
