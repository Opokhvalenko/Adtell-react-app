import { useMemo } from "react";
import { useLocation, useParams } from "react-router-dom";
import { canRetryArticle } from "@/lib/api";
import { sourceName } from "@/lib/format";
import { toHttpUrl } from "@/lib/url";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { useRetryFocus } from "@/lib/useRetryFocus";
import {
	ArticleError,
	ArticleSkeleton,
	BackLink,
	OriginalLink,
	StoryBody,
} from "./ArticleParts";
import { ARTICLE_TEXT } from "./articleText";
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
	const { items } = useFeed();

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
		<ArticleView key={id} id={id} knownUrl={knownUrl} cardTitle={cardTitle} />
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
}: {
	id: string;
	knownUrl: string | undefined;
	/** Read on every render: the feed can answer after the page has opened. */
	cardTitle: string | undefined;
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
				onRetry={canRetryArticle(error) ? retry : undefined}
			/>
		);
	}

	if (article === undefined) {
		return <ArticleSkeleton paused={query.fetchStatus === "paused"} />;
	}

	const source = sourceName(url);

	return (
		<article className="max-w-2xl">
			<BackLink />
			<header className="mb-8 border-b border-border pb-6">
				{source && (
					<p className="mb-2 break-words text-xs font-medium uppercase tracking-wider text-accent">
						{source}
					</p>
				)}
				<h1
					ref={titleRef}
					tabIndex={-1}
					className="break-words text-3xl font-semibold leading-tight tracking-tight text-fg focus:outline-none sm:text-4xl"
				>
					{heading}
				</h1>
				{url && (
					<div className="mt-5">
						<OriginalLink url={url} />
					</div>
				)}
			</header>
			<StoryBody body={body} hasOriginal={url !== undefined} />
		</article>
	);
}
