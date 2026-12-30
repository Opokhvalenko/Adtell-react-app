import { ArrowLeft, ExternalLink, LoaderCircle } from "lucide-react";
import { type MouseEvent, type Ref, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import WakeUpNotice from "@/components/WakeUpNotice";
import { articleErrorMessage } from "@/lib/api";
import { sourceName } from "@/lib/format";
import { historyIndex } from "@/lib/historyIndex";
import type { FeedItem } from "@/types/feed";
import { ArticleMeta } from "./ArticleMeta";
import { ARTICLE_TEXT } from "./articleText";
import { readFeedEntry, stepsToFeed } from "./feedSteps";
import type { ArticleBody } from "./renderSafeHtml";

export function ArticleSkeleton({ paused }: { paused: boolean }) {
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

export function ArticleError({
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

/** The top of a loaded story: source, title, the line from the feed and the original. */
export function StoryHeader({
	titleRef,
	title,
	url,
	item,
}: {
	titleRef: Ref<HTMLHeadingElement>;
	title: string;
	url: string | undefined;
	item: FeedItem | undefined;
}) {
	const source = sourceName(url);
	return (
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
				{title}
			</h1>
			<ArticleMeta item={item} storyUrl={url} />
			{url && (
				<div className="mt-5">
					<OriginalLink url={url} />
				</div>
			)}
		</header>
	);
}

/** The story's text, or a line saying there is none. */
export function StoryBody({
	body,
	hasOriginal,
}: {
	body: ArticleBody;
	hasOriginal: boolean;
}) {
	if (body.isEmpty) {
		return (
			<div className="rounded-card bg-surface-2 p-4 text-sm">
				<p className="text-fg">{ARTICLE_TEXT.empty}</p>
				{hasOriginal && (
					<p className="mt-1 text-muted">{ARTICLE_TEXT.emptyHint}</p>
				)}
			</div>
		);
	}
	return (
		// Feed HTML brings its own headings and links: keep them at reading size. Body
		// headings are h2–h4 (the page title is the only h1)
		<div className="prose max-w-none break-words prose-headings:font-semibold prose-headings:tracking-tight prose-h2:text-xl prose-h3:text-lg prose-h4:text-base prose-a:font-medium prose-a:text-accent prose-a:no-underline hover:prose-a:underline prose-img:rounded-card">
			{body.nodes}
		</div>
	);
}

const opensElsewhere = (event: MouseEvent) =>
	event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

/** The longest pause inside a double click: the usual setting of a computer. */
const DOUBLE_PRESS_MS = 500;

/** `mousedown` moves the focus, `click` opens. */
const PRESS_EVENTS = ["mousedown", "click"] as const;

/**
 * The feed comes back at once, so the second press of a double click would focus and open whatever
 * story is now under the pointer. By the time of the presses, not by a timer: a busy page gets the
 * second one late.
 */
function ignoreDoublePress(firstPress: number) {
	const onPress = (event: Event) => {
		if (event.timeStamp - firstPress > DOUBLE_PRESS_MS) {
			for (const type of PRESS_EVENTS)
				window.removeEventListener(type, onPress, true);
			return;
		}
		event.preventDefault();
		event.stopPropagation();
	};
	for (const type of PRESS_EVENTS) window.addEventListener(type, onPress, true);
}

/**
 * Goes back in the tab's history, as the browser's own button does, so the feed opens where it was
 * left. A plain link when the story was not opened from the feed, or for a new tab.
 */
export function BackLink() {
	const { state } = useLocation();
	const navigate = useNavigate();
	/** Pressed, and the browser has not gone back yet: on a busy page that takes a while. */
	const leaving = useRef(false);

	const goBack = (event: MouseEvent) => {
		if (opensElsewhere(event)) return;
		ignoreDoublePress(event.timeStamp);
		const steps = stepsToFeed(readFeedEntry(state), historyIndex());
		if (steps === null) return;
		event.preventDefault();
		// 0: the feed is already opening. One more press must not go past it
		if (steps === 0 || leaving.current) return;
		leaving.current = true;
		// Until the feed's code comes the story stays on screen, and Forward returns to this same link
		window.addEventListener(
			"popstate",
			() => {
				leaving.current = false;
			},
			{ once: true },
		);
		navigate(-steps);
	};

	return (
		<Link
			to="/"
			onClick={goBack}
			className="mb-6 inline-flex items-center gap-1.5 rounded-control text-sm pointer-coarse:min-h-11 text-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
		>
			<ArrowLeft aria-hidden="true" className="size-4" />
			{ARTICLE_TEXT.back}
		</Link>
	);
}

export function OriginalLink({ url }: { url: string }) {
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
