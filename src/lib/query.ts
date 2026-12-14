import { QueryClient, type QueryKey } from "@tanstack/react-query";
export const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			staleTime: 60_000,
			gcTime: 5 * 60_000,
			refetchOnWindowFocus: false,
			retry: 1,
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
