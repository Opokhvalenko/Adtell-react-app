import { useMemo } from "react";
import { useLocation, useParams } from "react-router-dom";
import { canRetryArticle } from "@/lib/api";
import { toHttpUrl } from "@/lib/url";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { useRetryFocus } from "@/lib/useRetryFocus";
import type { FeedItem } from "@/types/feed";
import {
	ArticleError,
	ArticleSkeleton,
	BackLink,
	StoryBody,
	StoryHeader,
} from "./ArticleParts";
import { ARTICLE_TEXT } from "./articleText";
import { NextStories } from "./NextStories";
import { renderArticleBody } from "./renderSafeHtml";
import { useArticle } from "./useArticle";
import { useFeed } from "./useFeed";

/** What the feed card passes in router state; history state can hold anything, so it is checked. */
type ArticleLinkState = { url?: unknown; title?: unknown };

function readLinkState(state: unknown): ArticleLinkState {
	return typeof state === "object" && state !== null ? state : {};
}

export default function ArticlePage() {
	// The route is `news/:id`, so the id is always there
	const { id = "" } = useParams<{ id: string }>();
	const state = readLinkState(useLocation().state);
	const { items, isPending: feedPending } = useFeed({ refresh: false });

	const item = useMemo(() => items.find((i) => i.id === id), [items, id]);
	// The server loads the story by its id. The link only names the source and opens the original,
	// and only a web address is linked: never `javascript:`/`data:` from a feed item or state
	const knownUrl = toHttpUrl(state.url) ?? toHttpUrl(item?.link) ?? undefined;
	// Unknown for a guest who opened a shared link: the server's title fills it in
	const cardTitle =
		(typeof state.title === "string" && state.title) ||
		item?.title ||
		undefined;

	// A new key per story: opening another article starts from a clean state, not the last
	// article's error, retry or text
	return (
		<ArticleView
			key={id}
			id={id}
			knownUrl={knownUrl}
			cardTitle={cardTitle}
			item={item}
			items={items}
			feedPending={feedPending}
		/>
	);
}

const isText = (value: string | undefined): value is string =>
	value !== undefined && value !== "";

/** The story's h1, also the tab title; while a story with no known title loads, the tab waits. */
function useHeading(
	title: string | undefined,
	state: "loading" | "error" | "loaded",
): string {
	const heading =
		title ||
		(state === "error"
			? ARTICLE_TEXT.unavailableTitle
			: ARTICLE_TEXT.defaultTitle);
	useDocumentTitle(
		title || state !== "loading" ? pageTitle(heading) : undefined,
	);
	return heading;
}

function ArticleView({
	id,
	knownUrl,
	cardTitle,
	item,
	items,
	feedPending,
}: {
	id: string;
	knownUrl: string | undefined;
	/** Read on every render: the feed can answer after the page has opened. */
	cardTitle: string | undefined;
	item: FeedItem | undefined;
	items: FeedItem[];
	/** The next stories are not there yet: a short page would grow when they come. */
	feedPending: boolean;
}) {
	const query = useArticle(id);
	const { titleRef, showError, retrying, error, retry } = useRetryFocus(query);

	// The body is checked like router state: only strings are shown
	const article = query.data;
	const serverTitle =
		typeof article?.title === "string" ? article.title : undefined;
	const html = typeof article?.html === "string" ? article.html : "";
	// The card's link first; a guest who opened a shared link has only the server's
	const url = knownUrl ?? toHttpUrl(article?.url) ?? undefined;
	const heading = useHeading(
		cardTitle || serverTitle,
		showError ? "error" : article === undefined ? "loading" : "loaded",
	);

	// Above the early returns, so the hook order never changes. «Untitled story» is never a title:
	// only the titles that came with the story are matched against its headings
	const body = useMemo(
		() =>
			renderArticleBody(html, {
				articleUrl: url,
				titles: [cardTitle, serverTitle].filter(isText),
			}),
		[html, url, cardTitle, serverTitle],
	);

	// One branch for «failed» and «retrying»: the button stays the same node and keeps focus
	if (showError) {
		return (
			<ArticleError
				titleRef={titleRef}
				title={heading}
				error={error}
				url={url}
				retrying={retrying}
				paused={query.isPaused}
				onRetry={canRetryArticle(error) ? retry : undefined}
			/>
		);
	}

	if (article === undefined) {
		return <ArticleSkeleton paused={query.fetchStatus === "paused"} />;
	}

	return (
		<div data-page-loading={feedPending || undefined} className="max-w-2xl">
			<BackLink />
			<article>
				<StoryHeader
					titleRef={titleRef}
					title={heading}
					url={url}
					item={item}
				/>
				<StoryBody body={body} hasOriginal={url !== undefined} />
			</article>
			<NextStories items={items} id={id} />
		</div>
	);
}
