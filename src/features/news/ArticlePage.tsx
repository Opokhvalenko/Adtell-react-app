import { ArrowLeft, ExternalLink, LoaderCircle } from "lucide-react";
import { type Ref, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import WakeUpNotice from "@/components/WakeUpNotice";
import { articleErrorMessage, canRetryArticle } from "@/lib/api";
import { sourceName } from "@/lib/format";
import { toHttpUrl } from "@/lib/url";
import { renderArticleBody } from "./renderSafeHtml";
import { useArticle } from "./useArticle";
import { useFeed } from "./useFeed";

export const ARTICLE_TEXT = {
	defaultTitle: "Untitled story",
	/** The heading when the story could not be loaded and no title is known */
	unavailableTitle: "Story unavailable",
	loading: "Loading…",
	back: "Back to feed",
	original: "Open original",
	retry: "Try again",
	retrying: "Trying again…",
	empty: "This story has no text we can show here.",
	emptyHint: "Open the original to read it.",
} as const;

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
	/** The error «Try again» answers: a refetch with no data puts the query back to pending,
	 *  so this keeps the error box (and its focused button) instead of the skeleton. */
	const [retryingAfter, setRetryingAfter] = useState<Error | null>(null);
	/** Set when a retry ends; the effect below moves focus once its result is rendered. */
	const [focusTitle, setFocusTitle] = useState(false);
	/** The page's h1: the story's title, or the error box's when the retry ended in an error. */
	const titleRef = useRef<HTMLHeadingElement>(null);

	// The body is checked like router state: only strings are shown
	const article = query.data;
	const serverTitle =
		typeof article?.title === "string" ? article.title : undefined;
	const html = typeof article?.html === "string" ? article.html : "";
	// The card's link first; a guest who opened a shared link has only the server's
	const url = knownUrl ?? toHttpUrl(article?.url) ?? undefined;
	const heading = cardTitle || serverTitle || ARTICLE_TEXT.defaultTitle;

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

	useEffect(() => {
		// Set in the retry's `finally`, after the answer: this render already shows its result
		if (!focusTitle) return;
		// A story, or an error with no «Try again» (404), removes the focused button, which leaves
		// focus on the body: it moves to the h1. A retryable error keeps the button and its focus,
		// and focus the reader has moved somewhere else stays there
		const active = document.activeElement;
		if (active === null || active === document.body) titleRef.current?.focus();
		setFocusTitle(false);
	}, [focusTitle]);

	async function retry() {
		// A second press sends nothing: the button is busy once this renders, and before that
		// TanStack Query joins a refetch of a query with no data to the one already running
		setRetryingAfter(query.error);
		try {
			await query.refetch();
		} finally {
			setRetryingAfter(null);
			setFocusTitle(true);
		}
	}

	const retrying = retryingAfter !== null && article === undefined;
	const failed = !query.isPending && article === undefined;

	// One branch for «failed» and «retrying»: the button stays the same node and keeps focus
	if (retrying || failed) {
		const error = query.error ?? retryingAfter;
		return (
			<ArticleError
				titleRef={titleRef}
				title={cardTitle || ARTICLE_TEXT.unavailableTitle}
				error={error}
				url={url}
				retrying={retrying}
				onRetry={canRetryArticle(error) ? () => void retry() : undefined}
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
			{body.isEmpty ? (
				<div className="rounded-card bg-surface-2 p-4 text-sm">
					<p className="text-fg">{ARTICLE_TEXT.empty}</p>
					{url && <p className="mt-1 text-muted">{ARTICLE_TEXT.emptyHint}</p>}
				</div>
			) : (
				// Feed HTML brings its own headings and links: keep them at reading size. Body
				// headings are h2–h4 (the page title is the only h1)
				<div className="prose max-w-none break-words prose-headings:font-semibold prose-headings:tracking-tight prose-h2:text-xl prose-h3:text-lg prose-h4:text-base prose-a:font-medium prose-a:text-accent prose-a:no-underline hover:prose-a:underline prose-img:rounded-card">
					{body.nodes}
				</div>
			)}
		</article>
	);
}

function ArticleSkeleton({ paused }: { paused: boolean }) {
	return (
		<div className="max-w-2xl">
			<output className="sr-only">{ARTICLE_TEXT.loading}</output>
			{/* Outside aria-busy, which would hold the announcement back; its line is reserved,
			    so the skeleton does not jump when the text appears (as on the feed) */}
			<WakeUpNotice
				pending
				paused={paused}
				className="mb-4 min-h-10 sm:min-h-5"
			/>
			<div
				aria-hidden="true"
				aria-busy="true"
				className="animate-pulse space-y-3"
			>
				<div className="h-3 w-24 rounded bg-surface-2" />
				<div className="h-9 w-4/5 rounded bg-surface-2" />
				<div className="h-4 w-full rounded bg-surface-2" />
				<div className="h-4 w-11/12 rounded bg-surface-2" />
				<div className="h-4 w-3/4 rounded bg-surface-2" />
			</div>
		</div>
	);
}

function ArticleError({
	titleRef,
	title,
	error,
	url,
	retrying,
	onRetry,
}: {
	titleRef: Ref<HTMLHeadingElement>;
	title: string;
	error: unknown;
	url: string | undefined;
	retrying: boolean;
	/** Only when a second try can help (`canRetryArticle`). */
	onRetry: (() => void) | undefined;
}) {
	return (
		<div className="max-w-2xl">
			<BackLink />
			<h1
				ref={titleRef}
				tabIndex={-1}
				className="mb-2 break-words text-2xl font-semibold tracking-tight text-fg focus:outline-none"
			>
				{title}
			</h1>
			{/* One live element for the error and the retry status, so both are announced */}
			<p
				role="alert"
				className={`mb-5 flex items-center gap-2 text-sm ${retrying ? "text-muted" : "text-danger"}`}
			>
				{retrying && (
					<LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
				)}
				{retrying ? ARTICLE_TEXT.retrying : articleErrorMessage(error)}
			</p>
			<div className="flex flex-wrap items-center gap-3">
				{onRetry && (
					<Button
						variant="secondary"
						size="sm"
						aria-disabled={retrying || undefined}
						onClick={() => {
							if (!retrying) onRetry();
						}}
					>
						{ARTICLE_TEXT.retry}
					</Button>
				)}
				{url && <OriginalLink url={url} />}
			</div>
		</div>
	);
}

function BackLink() {
	return (
		<Link
			to="/"
			className="mb-6 inline-flex items-center gap-1.5 rounded-control text-sm pointer-coarse:min-h-11 text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
		>
			<ArrowLeft aria-hidden="true" className="size-4" />
			{ARTICLE_TEXT.back}
		</Link>
	);
}

function OriginalLink({ url }: { url: string }) {
	return (
		<a
			href={url}
			className="btn-ghost h-9"
			rel="noopener noreferrer"
			target="_blank"
		>
			{ARTICLE_TEXT.original}
			<ExternalLink aria-hidden="true" className="size-4" />
		</a>
	);
}
