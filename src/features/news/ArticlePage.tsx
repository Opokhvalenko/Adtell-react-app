import { ArrowLeft, ExternalLink } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { articleErrorMessage, fetchArticleById } from "@/lib/api";
import { sourceName } from "@/lib/format";
import { toHttpUrl } from "@/lib/url";
import { renderSafeHtml } from "./renderSafeHtml";
import { useFeed } from "./useFeed";

export const ARTICLE_TEXT = {
	defaultTitle: "Untitled story",
	/** The heading when the story could not be loaded and no title is known */
	unavailableTitle: "Story unavailable",
	loading: "Loading…",
	back: "Back to feed",
	original: "Open original",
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
	// article's error or text
	return (
		<ArticleView key={id} id={id} knownUrl={knownUrl} cardTitle={cardTitle} />
	);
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
	const [serverTitle, setServerTitle] = useState<string>();
	const [html, setHtml] = useState<string>("");
	const [loadedUrl, setLoadedUrl] = useState<string | undefined>();
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			try {
				const a = await fetchArticleById(id);
				if (!cancelled) {
					// The body is checked like router state: only strings are shown
					setServerTitle(typeof a.title === "string" ? a.title : undefined);
					setHtml(typeof a.html === "string" ? a.html : "");
					setLoadedUrl(toHttpUrl(a.url) ?? undefined);
				}
			} catch (e: unknown) {
				if (!cancelled) setError(articleErrorMessage(e));
			} finally {
				if (!cancelled) setLoading(false);
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [id]);

	// The card's link first; a guest who opened a shared link has only the server's
	const url = knownUrl ?? loadedUrl;
	const heading = cardTitle || serverTitle || ARTICLE_TEXT.defaultTitle;

	if (loading) {
		return (
			<div className="mx-auto max-w-2xl" aria-busy="true">
				<output className="sr-only">{ARTICLE_TEXT.loading}</output>
				<div aria-hidden="true" className="animate-pulse space-y-3">
					<div className="h-3 w-24 rounded bg-surface-2" />
					<div className="h-9 w-4/5 rounded bg-surface-2" />
					<div className="h-4 w-full rounded bg-surface-2" />
					<div className="h-4 w-11/12 rounded bg-surface-2" />
					<div className="h-4 w-3/4 rounded bg-surface-2" />
				</div>
			</div>
		);
	}

	const source = sourceName(url);

	if (error) {
		return (
			<div className="mx-auto max-w-2xl">
				<BackLink />
				<h1 className="mb-2 text-2xl font-semibold tracking-tight text-fg">
					{cardTitle || ARTICLE_TEXT.unavailableTitle}
				</h1>
				<p className="mb-5 text-sm text-danger">{error}</p>
				{url && <OriginalLink url={url} />}
			</div>
		);
	}

	return (
		<article className="mx-auto max-w-2xl">
			<BackLink />
			<header className="mb-8 border-b border-border pb-6">
				{source && (
					<p className="mb-2 text-xs font-medium uppercase tracking-wider text-accent">
						{source}
					</p>
				)}
				<h1 className="text-3xl font-semibold leading-tight tracking-tight text-fg sm:text-4xl">
					{heading}
				</h1>
				{url && (
					<div className="mt-5">
						<OriginalLink url={url} />
					</div>
				)}
			</header>
			{/* Feed HTML brings its own headings and links: keep them at reading size */}
			<div className="prose max-w-none break-words prose-headings:font-semibold prose-headings:tracking-tight prose-h1:text-2xl prose-h2:text-xl prose-h3:text-lg prose-a:font-medium prose-a:text-accent prose-a:no-underline hover:prose-a:underline prose-img:rounded-card">
				{renderSafeHtml(html, url)}
			</div>
		</article>
	);
}

function BackLink() {
	return (
		<Link
			to="/"
			className="mb-6 inline-flex items-center gap-1.5 rounded-control text-sm text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
