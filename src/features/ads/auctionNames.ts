import {
	HOUSE_BOTTOM_SLOT_ID,
	HOUSE_TOP_SLOT_ID,
	INLINE_SLOT_ID,
	LEFT_SLOT_ID,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "@/components/ads/placements";
import { OWN_AD_SERVER_ADAPTER } from "@/config/analytics";

/**
 * The bidder code of a line item from our own ad server (My ads); the same value as
 * `OWN_AD_SERVER` in `modules/ownAdServer.js` (a test keeps the two equal).
 */
export const OWN_AD_SERVER_BIDDER = OWN_AD_SERVER_ADAPTER;

/** The slots on Ad Demo (`DemoSlots`). */
export const DEMO_SLOT_IDS: readonly string[] = [TOP_SLOT_ID, RIGHT_SLOT_ID];

// A Map, not an object: codes come from page events, and "constructor" must not hit the prototype
const SLOT_NAMES: ReadonlyMap<string, string> = new Map([
	[TOP_SLOT_ID, "Banner"],
	[RIGHT_SLOT_ID, "300×250 box"],
	[LEFT_SLOT_ID, "Left box"],
	[INLINE_SLOT_ID, "In-feed box"],
	[HOUSE_TOP_SLOT_ID, "Top house ad"],
	[HOUSE_BOTTOM_SLOT_ID, "Bottom house ad"],
]);

const BIDDER_NAMES: ReadonlyMap<string, string> = new Map([
	[OWN_AD_SERVER_BIDDER, "AdTell ad"],
	["adtelligent", "Adtelligent"],
	["bidmatic", "Bidmatic"],
	["pokhvalenko_local", "Test bidder"],
]);

/** A slot's display name; an unknown slot shows its code. */
export function slotName(code: string): string {
	return SLOT_NAMES.get(code) ?? code;
}

/** A bidder's display name; an unknown bidder shows its code. */
export function bidderName(code: string): string {
	return BIDDER_NAMES.get(code) ?? code;
}
