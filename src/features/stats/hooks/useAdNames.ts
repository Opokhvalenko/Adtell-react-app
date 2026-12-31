import { useQuery } from "@tanstack/react-query";
import type { MyAdsList } from "@/features/myAds/types";
import { myAdsQuery } from "@/features/myAds/useMyAds";
import { useAuth } from "@/store/auth";

/** Names of ads by their ID, which is the Creative ID of their events. */
export type AdNames = ReadonlyMap<string, string>;

export const NO_NAMES: AdNames = new Map();

/** Outside the hook, so the same list gives the same map and the columns are not built again. */
const toNames = ({ ads }: MyAdsList): AdNames =>
	new Map(ads.map((ad) => [ad.id, ad.name]));

/**
 * The names of the signed-in account's own ads, from the list of My ads; asked for only when
 * `needed`. Without the list there are no names, and that is not an error: the IDs are enough.
 */
export function useAdNames(needed: boolean): AdNames {
	const userId = useAuth((s) => s.userId);
	const { data } = useQuery({
		...myAdsQuery(userId),
		enabled: needed && userId !== null,
		select: toNames,
	});
	return data ?? NO_NAMES;
}
