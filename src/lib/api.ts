import { reportError } from "@/reporting/errors";
import type { FeedItem, FeedResponse } from "@/types/feed";
import { API_BASE } from "./apiBase";
import { summarizeFeedContent } from "./feedContent";
import { firstValidDate } from "./format";
import { apiFetch } from "./http";
import { isRecord } from "./isRecord";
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

/** No HTTP status: the answer came but its body is not what the page reads. */
const MALFORMED_RESPONSE_STATUS = 0;

/** The answer came in a shape the page cannot read; asking again gets the same shape. */
export function isMalformedResponse(error: unknown): boolean {
	return (
		error instanceof ApiRequestError &&
		error.status === MALFORMED_RESPONSE_STATUS
	);
}

const isFilledText = (v: unknown): v is string =>
	typeof v === "string" && v !== "";

/** An optional text field: anything but a string counts as missing. */
const textOrNull = (v: unknown): string | null =>
	typeof v === "string" ? v : null;

/**
 * One story as the backend sends it (`RawFeedItem`), or `null` when it cannot be shown: no id
 * (no React key, no route) or no link (nothing to open). A title may be `""`. The optional
 * fields go through their own checks and are dropped, not refused, when they are wrong.
 */
function toFeedItem(v: unknown): FeedItem | null {
	if (!isRecord(v)) return null;
	const { id, title, link } = v;
	if (!isFilledText(id) || typeof title !== "string" || !isFilledText(link)) {
		return null;
	}
	return {
		id,
		title,
		link,
		date: firstValidDate(textOrNull(v.pubDate), textOrNull(v.createdAt)),
		...summarizeFeedContent(textOrNull(v.content)),
		image: toHttpsImageUrl(v.image),
	};
}

function malformedFeed(): ApiRequestError {
	// Reported once (it is not retried); the body stays out of the report
	reportError(new Error("Feed: answer with an unexpected shape"), {
		where: "fetchFeed",
	});
	return new ApiRequestError("feed", MALFORMED_RESPONSE_STATUS);
}

export async function fetchFeed(): Promise<FeedResponse> {
	const res = await apiFetch(`${API_BASE}/feed`);
	if (!res.ok) throw new ApiRequestError("feed", res.status);

	const raw: unknown = await res.json().catch(() => null);
	if (!isRecord(raw)) throw malformedFeed();
	// No `items` key is an empty feed; `items: null` or any other non-list is a broken contract
	const sent = "items" in raw ? raw.items : [];
	if (!Array.isArray(sent)) throw malformedFeed();

	const items: FeedItem[] = [];
	for (const it of sent) {
		const item = toFeedItem(it);
		if (item) items.push(item);
	}
	// Every story unreadable: an empty feed would hide a broken contract
	if (sent.length > 0 && items.length === 0) throw malformedFeed();
	const skipped = sent.length - items.length;
	// Only the count: titles and links are content and stay out of error reports
	if (skipped > 0) {
		reportError(new Error("Feed: items with an unexpected shape skipped"), {
			where: "fetchFeed",
			skipped,
		});
	}

	return {
		items,
		cursor: textOrNull(raw.cursor),
		title: typeof raw.title === "string" ? raw.title : undefined,
	};
}

/** What the article page reads; the server sends more. The page checks each field's type. */
export type Article = { url?: unknown; title?: unknown; html?: unknown };

/** A story from the feed, by its feed id: the server fetches only links its feed stored. */
export async function fetchArticleById(id: string): Promise<Article> {
	const res = await apiFetch(`${API_BASE}/article/${encodeURIComponent(id)}`);
	if (!res.ok) throw new ApiRequestError("article", res.status);
	const body: unknown = await res.json().catch(() => null);
	// `null`, an array or invalid JSON would break the page: treat it as a failure
	if (!isRecord(body)) {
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
