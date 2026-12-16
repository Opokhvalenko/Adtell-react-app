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
};

/**
 * The ad as a Pause / Resume answer gives it. `preview` is left out when the answer had none
 * that could be read (an older server): the list then keeps the one it already shows.
 */
export type UpdatedAd = Omit<MyAd, "preview"> & { preview?: MyAdPreview };

/**
 * What the ad shows, for the small box next to its name. `image.url` is always a stored
 * creative image on this site (`/api/creative-images/<uuid>`); an HTML ad's markup is never sent.
 */
export type MyAdPreview =
	| { kind: "image"; url: string }
	| { kind: "html" }
	| { kind: "none" };
