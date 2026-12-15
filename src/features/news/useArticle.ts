import { useQuery } from "@tanstack/react-query";
import { type Article, fetchArticleById } from "@/lib/api";

/**
 * One story by its feed id. No automatic retry (the global default is one): each try makes
 * the server fetch the source site again, which is slow and rate-limited, so the reader
 * decides with «Try again». For the same reason nothing refetches on its own when the
 * network comes back: an error box would turn into the skeleton under the reader.
 */
export function useArticle(id: string) {
	return useQuery<Article, Error>({
		queryKey: ["article", id],
		queryFn: () => fetchArticleById(id),
		retry: false,
		refetchOnReconnect: false,
	});
}
