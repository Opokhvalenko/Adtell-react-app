import {
	type QueryKey,
	queryOptions,
	useMutation,
	useMutationState,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useRef } from "react";
import { userQueryKey, writeQueryData } from "@/lib/query";
import { retryUnlessClientError } from "@/lib/requestError";
import { useAuth } from "@/store/auth";
import {
	deleteAd,
	fetchAdPreview,
	fetchMyAds,
	isAdGone,
	isBadShape,
	setAdActive,
} from "./api";
import type { HtmlAd, MyAd, MyAdsList } from "./types";

const MY_ADS_SCOPE = "myAds";
/** Not under `myAds`: a reload of the list must not ask for every preview again. */
const AD_PREVIEW_SCOPE = "adPreview";
const TOGGLE = "toggle";
const DELETE = "delete";

/** Key of the list for one account; exported for tests. */
export function myAdsKey(userId: string): QueryKey {
	return userQueryKey(userId, MY_ADS_SCOPE);
}

type ToggleVars = { id: string; active: boolean };
type DeleteVars = { id: string };

function idOf(variables: unknown): string | null {
	if (typeof variables !== "object" || variables === null) return null;
	const id = "id" in variables ? variables.id : null;
	return typeof id === "string" ? id : null;
}

/** Ids with a request of this kind on its way, so only those rows wait. */
function usePendingIds(mutationKey: QueryKey): ReadonlySet<string> {
	const ids = useMutationState({
		filters: { mutationKey, status: "pending" },
		select: (m) => idOf(m.state.variables),
	});
	return new Set(ids.filter((id): id is string => id !== null));
}

/** A wrong-shape answer will be the same next time; only 5xx / network errors are retried. */
function shouldRetry(failures: number, error: unknown): boolean {
	return !isBadShape(error) && retryUnlessClientError(failures, error);
}

/** The list as a query: every place that reads it shares one cached list and one retry rule. */
export function myAdsQuery(userId: string | null) {
	return queryOptions<MyAdsList>({
		queryKey: myAdsKey(userId ?? ""),
		queryFn: () => fetchMyAds(),
		retry: shouldRetry,
	});
}

/** The markup of one HTML ad. An ad cannot be edited, so a cached answer never goes stale. */
export function adPreviewQuery(userId: string | null, adId: string) {
	return queryOptions<HtmlAd>({
		queryKey: userQueryKey(userId ?? "", AD_PREVIEW_SCOPE, adId),
		queryFn: ({ signal }) => fetchAdPreview(adId, signal),
		staleTime: Number.POSITIVE_INFINITY,
		retry: shouldRetry,
	});
}

/**
 * The signed-in account's ads plus Pause / Resume / Delete. Every change waits for the server
 * (no optimistic guess); a second press on the same row while its request runs sends nothing.
 * The returned actions resolve `true` when done, `false` when the press was ignored, and reject
 * with the request error so the page can show its own text.
 */
export function useMyAds() {
	const userId = useAuth((s) => s.userId);
	const queryClient = useQueryClient();
	// Without an account there is nothing to load and the query stays pending: the page sits
	// behind RequireAuth, which shows its own loading until the account is known
	const key = myAdsKey(userId ?? "");
	const toggleKey = [...key, TOGGLE];
	const deleteKey = [...key, DELETE];

	const query = useQuery({
		...myAdsQuery(userId),
		enabled: userId !== null,
		// Coming back from «Create ad» must show the new ad
		staleTime: 0,
	});

	const writeList = (update: (ads: MyAd[]) => MyAd[], reload = false) =>
		writeQueryData<MyAdsList>(
			queryClient,
			key,
			(list) => ({ ...list, ads: update(list.ads) }),
			reload,
		);

	const toggle = useMutation({
		mutationKey: toggleKey,
		mutationFn: ({ id, active }: ToggleVars) => setAdActive(id, active),
		onSuccess: async (ad) => {
			// Changed on the server but the answer was unreadable: ask for the list again
			if (ad === null) {
				await queryClient.invalidateQueries({ queryKey: key });
				return;
			}
			// What the answer left out stays as the row already shows it
			await writeList((ads) =>
				ads.map((a) => (a.id === ad.id ? { ...a, ...ad } : a)),
			);
		},
		onError: (error) => {
			// Deleted elsewhere: the refetch takes the row away
			if (isAdGone(error))
				void queryClient.invalidateQueries({ queryKey: key });
		},
	});

	const remove = useMutation({
		mutationKey: deleteKey,
		mutationFn: ({ id }: DeleteVars) => deleteAd(id),
		onSuccess: async (_, { id }) => {
			await writeList((ads) => ads.filter((a) => a.id !== id), true);
		},
	});

	const toggling = usePendingIds(toggleKey);
	const deleting = usePendingIds(deleteKey);
	// Pending state reaches the buttons only on the next render; this guards the same tick
	const inFlight = useRef(new Set<string>());

	/**
	 * One request per row and action at a time; Pause and Delete of one row do not block each
	 * other. Resolves `false` when the press was ignored, so the caller does not read it as done.
	 */
	async function once(
		action: string,
		id: string,
		run: () => Promise<unknown>,
	): Promise<boolean> {
		const slot = `${action}:${id}`;
		if (inFlight.current.has(slot)) return false;
		inFlight.current.add(slot);
		try {
			await run();
			return true;
		} finally {
			inFlight.current.delete(slot);
		}
	}

	return {
		query,
		toggling,
		deleting,
		setActive: (id: string, active: boolean) =>
			once(TOGGLE, id, () => toggle.mutateAsync({ id, active })),
		deleteAd: (id: string) =>
			once(DELETE, id, () => remove.mutateAsync({ id })),
	};
}
