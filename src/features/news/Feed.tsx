import { ArrowRight, CircleAlert, Inbox, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import Loader from "@/components/Loader";
import { Button } from "@/components/ui/Button";
import WakeUpNotice from "@/components/WakeUpNotice";
import { formatArticleDate, parseDate, sourceName } from "@/lib/format";
import { useAuth } from "@/store/auth";
import type { FeedItem } from "@/types/feed";
import { useFeed } from "./useFeed";

export const FEED_TEXT = {
	guestNote: "Full articles are for signed-in readers.",
	guestSignIn: "Sign in to read them",
	guestAction: "Sign in to read",
	memberAction: "Read more",
} as const;

export default function Feed() {
	const { items, isLoading, isError, refetch } = useFeed();
	// Only a settled "signed out" counts: while the session check runs, cards keep the neutral label
	const isGuest = useAuth((s) => !s.isLoading && !s.isLoggedIn);
	const actionLabel = isGuest ? FEED_TEXT.guestAction : FEED_TEXT.memberAction;

	if (isLoading) {
		return (
			<div className="flex flex-col items-center justify-center py-12">
				<Loader label="Loading news..." />
				<WakeUpNotice pending />
			</div>
		);
	}

	if (isError) {
		return (
			<div className="py-12 text-center">
				<CircleAlert
					aria-hidden="true"
					className="mx-auto mb-3 size-8 text-muted"
				/>
				<h1 className="mb-1 text-lg font-semibold text-fg">
					Failed to load feed
				</h1>
				<p className="mb-5 text-sm text-muted">
					The news server did not answer. It may still be waking up.
				</p>
				<Button variant="primary" onClick={() => refetch()}>
					<RefreshCw aria-hidden="true" className="size-4" />
					Try again
				</Button>
			</div>
		);
	}

	return (
		<section className="space-y-6">
			<header className="flex flex-col gap-1 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
				<div>
					<h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
						Latest News
					</h1>
					<p className="mt-1 text-sm text-muted">
						Stories from the feeds the server collects
					</p>
				</div>
				<p className="text-sm text-muted">{items.length} articles</p>
			</header>

			{isGuest && items.length > 0 && (
				<p className="rounded-card bg-surface-2 px-4 py-3 text-sm text-fg">
					{FEED_TEXT.guestNote}{" "}
					<Link to="/login" className="link">
						{FEED_TEXT.guestSignIn}
					</Link>
				</p>
			)}

			{items.length === 0 ? (
				<div className="py-16 text-center">
					<Inbox
						aria-hidden="true"
						className="mx-auto mb-3 size-8 text-muted"
					/>
					<h2 className="mb-1 text-lg font-semibold text-fg">
						Nothing here yet
					</h2>
					<p className="mb-5 text-sm text-muted">
						Check back later for new stories
					</p>
					<Button onClick={() => refetch()}>
						<RefreshCw aria-hidden="true" className="size-4" />
						Refresh
					</Button>
				</div>
			) : (
				<ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{items.map((it: FeedItem) => (
						<li key={it.id}>
							<FeedCard item={it} actionLabel={actionLabel} />
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

function FeedCard({
	item,
	actionLabel,
}: {
	item: FeedItem;
	actionLabel: string;
}) {
	const source = sourceName(item.link);
	const date = parseDate(item.date);
	return (
		<article className="card group relative flex h-full flex-col p-4 transition-colors duration-150 hover:border-accent">
			<p className="mb-2 flex items-center gap-1.5 text-xs text-muted">
				{source && <span className="truncate font-medium">{source}</span>}
				{source && <span aria-hidden="true">·</span>}
				<time dateTime={date?.toISOString()} className="shrink-0">
					{formatArticleDate(item.date)}
				</time>
			</p>
			<h2
				className="mb-4 line-clamp-3 text-base font-semibold leading-snug text-fg"
				title={item.title}
			>
				{item.title}
			</h2>
			<Link
				to={`/news/${item.id}`}
				state={{ url: item.link, title: item.title }}
				aria-label={`${actionLabel}: ${item.title}`}
				// The link covers the whole card, so the card is one target
				className="mt-auto inline-flex items-center gap-1 text-sm font-medium text-accent after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent"
			>
				{actionLabel}
				<ArrowRight aria-hidden="true" className="size-4" />
			</Link>
		</article>
	);
}
