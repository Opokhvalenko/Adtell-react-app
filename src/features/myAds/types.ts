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
};
