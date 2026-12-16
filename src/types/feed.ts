/** A feed item as the API sends it. */
export type RawFeedItem = {
	id: string;
	title: string;
	link: string;
	createdAt?: string | null;
	pubDate?: string | null;
	/** RSS item HTML (untrusted): read as text only, never rendered */
	content?: string | null;
	/** The story picture's address (untrusted): checked before it reaches a `src` */
	image?: unknown;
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
	/** When the story was published (`pubDate`), else when the server saved it */
	date: string | null;
	excerpt: string | null;
	points: number | null;
	comments: number | null;
	/** An absolute https picture address, or null when there is none */
	image: string | null;
};

export type FeedResponse = {
	items: FeedItem[];
	cursor: string | null;
	title?: string;
};
