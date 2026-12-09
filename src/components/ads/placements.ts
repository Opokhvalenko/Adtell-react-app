/**
 * From here one sticky ad sits right of the content; below it one inline slot replaces it.
 * With the top banner that is 2 ad units in the first screen.
 */
export const SIDEBARS_QUERY = "(min-width: 1280px)";

/** Only very wide screens get a second sidebar (left), where it does not squeeze the text. */
export const LEFT_SIDEBAR_QUERY = "(min-width: 1600px)";

/** The one inline 300×250 slot on narrow screens (in the feed on Home, under the page elsewhere). */
export const INLINE_SLOT_ID = "ad-mobile-bidmatic";

// Module constants: AdSlot re-mounts when `sizes` changes identity
export const RECTANGLE_SIZES: SizeStr[] = ["300x250"];
