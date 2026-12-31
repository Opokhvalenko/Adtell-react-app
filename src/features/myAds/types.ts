/**
 * One of the signed-in account's own ads (a BE `OwnLineItem`). Only the fields this page reads
 * are typed: each of them is checked at runtime in `api.ts`, the rest of the answer is ignored.
 */
export type MyAd = {
	id: string;
	name: string;
	/** "300x250"; empty when the creative has no fixed size. */
	sizes: string[];
	/** Paused ads (`false`) are never picked for a bid. */
	active: boolean;
	/** ISO date-time. */
	createdAt: string;
	preview: MyAdPreview;
	/** Left out when the answer had none that could be read: the row then says nothing about them. */
	terms?: AdTerms;
};

/** What the ad bids and to whom it may be shown. */
export type AdTerms = {
	/** The price the ad bids, USD per 1,000 impressions; `null` when it has none. */
	cpm: number | null;
	/** Two-letter country codes; empty means every country. */
	geo: string[];
	/** Impressions a day for one visitor; `null` means no cap. */
	dailyCap: number | null;
};

/** The account's ads with how many it may have; `null` when the answer gave no usable number. */
export type MyAdsList = { ads: MyAd[]; limit: number | null };

/**
 * The ad as a Pause / Resume answer gives it. `preview` and `terms` are left out when the answer
 * had none that could be read (an older server): the list then keeps those it already shows.
 */
export type UpdatedAd = Omit<MyAd, "preview"> & { preview?: MyAdPreview };

/**
 * What the ad shows, for the small box next to its name. `image.url` is always a stored
 * creative image on this site (`/api/creative-images/<uuid>`); an HTML ad's markup is asked for
 * separately (`HtmlAd`).
 */
export type MyAdPreview =
	{ kind: "image"; url: string } | { kind: "html" } | { kind: "none" };

/** An own HTML ad as a bid would send it: its markup and size in px. */
export type HtmlAd = { html: string; w: number; h: number };
