import type { FeedItem, FeedResponse, RawFeedResponse } from "@/types/feed";
import { API_BASE } from "./apiBase";
import { summarizeFeedContent } from "./feedContent";
import { firstValidDate } from "./format";
import { apiFetch } from "./http";
import { toHttpsImageUrl } from "./url";

/** A failed API call. The UI picks its own text by status; the server's body is never shown. */
export class ApiRequestError extends Error {
	constructor(
		readonly endpoint: string,
		readonly status: number,
	) {
		super(`${endpoint} request failed with status ${status}`);
		this.name = "ApiRequestError";
	}
}

export async function fetchFeed(): Promise<FeedResponse> {
	const res = await apiFetch(`${API_BASE}/feed`);
	if (!res.ok) throw new ApiRequestError("feed", res.status);

	const raw = (await res.json()) as RawFeedResponse;

	const items: FeedItem[] = (raw.items ?? []).map((it) => ({
		id: it.id,
		title: it.title,
		link: it.link,
		date: firstValidDate(it.pubDate, it.createdAt),
		...summarizeFeedContent(it.content),
		image: toHttpsImageUrl(it.image),
	}));

	return { items, cursor: raw.cursor ?? null, title: raw.title };
}

/** What the article page reads; the server sends more. The page checks each field's type. */
export type Article = { url?: unknown; title?: unknown; html?: unknown };

/** No HTTP status: the answer came but its body is not what the page reads. */
const MALFORMED_RESPONSE_STATUS = 0;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** A story from the feed, by its feed id: the server fetches only links its feed stored. */
export async function fetchArticleById(id: string): Promise<Article> {
	const res = await apiFetch(`${API_BASE}/article/${encodeURIComponent(id)}`);
	if (!res.ok) throw new ApiRequestError("article", res.status);
	const body: unknown = await res.json();
	// `null` or an array would be valid query data and break the page: treat it as a failure
	if (!isPlainObject(body)) {
		throw new ApiRequestError("article", MALFORMED_RESPONSE_STATUS);
	}
	return body;
}

const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY = 429;
const HTTP_BAD_GATEWAY = 502;
const HTTP_UNAVAILABLE = 503;

export const ARTICLE_ERROR_TEXT = {
	notInFeed: "This story is no longer in the feed.",
	refused: "This link cannot be opened here.",
	busy: "Too many requests. Try again in a minute.",
	source:
		"The source site did not let us load this article. Open the original instead.",
	unavailable: "The article is temporarily unavailable.",
} as const;

export function articleErrorMessage(error: unknown): string {
	const status = error instanceof ApiRequestError ? error.status : 0;
	if (status === HTTP_NOT_FOUND) return ARTICLE_ERROR_TEXT.notInFeed;
	if (status === HTTP_BAD_REQUEST) return ARTICLE_ERROR_TEXT.refused;
	// 503: the server is already loading as many articles as it allows
	if (status === HTTP_TOO_MANY || status === HTTP_UNAVAILABLE)
		return ARTICLE_ERROR_TEXT.busy;
	if (status === HTTP_BAD_GATEWAY) return ARTICLE_ERROR_TEXT.source;
	return ARTICLE_ERROR_TEXT.unavailable;
}

/**
 * Whether «Try again» can help: not for a story the feed no longer holds (404) or a link the
 * server refuses (400) — the same request gives the same answer. Busy, source and network
 * failures can pass on a second try.
 */
export function canRetryArticle(error: unknown): boolean {
	const status = error instanceof ApiRequestError ? error.status : 0;
	return status !== HTTP_NOT_FOUND && status !== HTTP_BAD_REQUEST;
}
