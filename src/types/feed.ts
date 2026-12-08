/** Feed item as the backend sends it. Dates may be ISO or the older `Date#toString()` text. */
export type RawFeedItem = {
	id: string;
	title: string;
	link: string;
	createdAt?: string | null;
	pubDate?: string | null;
};

export type RawFeedResponse = {
	items?: RawFeedItem[];
	cursor?: string | null;
	title?: string;
};

export type FeedItem = {
	id: string;
	title: string;
	link: string;
	/** When the article was published (pubDate), else when it was stored (createdAt). */
	date: string | null;
};

export type FeedResponse = {
	items: FeedItem[];
	cursor: string | null;
	title?: string;
};
