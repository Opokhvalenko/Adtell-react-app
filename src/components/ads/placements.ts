/**
 * From here one sticky ad sits right of the content; below it one inline slot replaces it.
 * With the top banner that is 2 ad units in the first screen.
 */
export const SIDEBARS_QUERY = "(min-width: 1280px)";

/** Only very wide screens get a second sidebar (left), where it does not squeeze the text. */
export const LEFT_SIDEBAR_QUERY = "(min-width: 1600px)";

/** The one inline 300×250 slot on narrow screens (in the feed on Home, under the page elsewhere). */
export const INLINE_SLOT_ID = "ad-mobile-bidmatic";

/** "300x250" as numbers; a malformed size falls back to the rectangle. */
export function parseSize(s: SizeStr) {
	const [w, h] = s.split("x").map((n) => parseInt(n, 10));
	return { w: Number.isFinite(w) ? w : 300, h: Number.isFinite(h) ? h : 250 };
}

// Module constants: AdSlot re-mounts when `sizes` changes identity
export const RECTANGLE_SIZES: SizeStr[] = ["300x250"];

/**
 * Page gutters around the top banner (16 px each side: the reader's banner row on a phone,
 * which from sm has 24 px on the left and none on the right, and Ad Demo's
 * slot column, which takes back 8 of the advertiser page's 24 px from sm) plus the slot's 1 px frame on each
 * side (the slot is content-box); the same number as `BANNER_CHROME_PX` in
 * `modules/prebid.auction.js`, whose `topBannerSizes` asks bidders for the same one size
 * (a test keeps the two tables equal). It picks the tier: below `AD_FIT_MIN_PX` the ad rows drop
 * the gutters and the banner its side frame, so there the real chrome is 0.
 */
export const BANNER_CHROME_PX = 34;
const PHONE_BANNER_W = 320;
/**
 * The narrowest screen where the phone banner fits beside the gutters: the `ad-fit` breakpoint
 * in index.css (a test keeps the two equal).
 */
export const AD_FIT_MIN_PX = PHONE_BANNER_W + BANNER_CHROME_PX;
const LEADERBOARD_W = 970;
const BANNER_W = 728;

// One size per breakpoint, so every page shows the same banner at the same width.
export const WIDE_BANNER_SIZES: SizeStr[] = ["970x90"];
export const MEDIUM_BANNER_SIZES: SizeStr[] = ["728x90"];
export const PHONE_BANNER_SIZES: SizeStr[] = ["320x50"];

/** The top-banner size for this width, the single source for every banner slot. */
export function bannerSizesFor(viewportWidth: number): SizeStr[] {
	if (LEADERBOARD_W + BANNER_CHROME_PX <= viewportWidth)
		return WIDE_BANNER_SIZES;
	if (BANNER_W + BANNER_CHROME_PX <= viewportWidth) return MEDIUM_BANNER_SIZES;
	return PHONE_BANNER_SIZES;
}

/** The top banner's DOM id: the auction module finds the slot by it (`grab` in prebid.auction.js). */
export const TOP_SLOT_ID = "ad-top-adtelligent";
/** The 300×250 slot right of the content (reader shell) and in the Ad Demo preview. */
export const RIGHT_SLOT_ID = "ad-right-bidmatic";
/** The 300×250 slot left of the content on very wide screens (reader shell only). */
export const LEFT_SLOT_ID = "ad-left-adtelligent";

/** Every slot id the auction module looks up; one id = one role, one element per page. */
export const AD_SLOT_IDS = [
	TOP_SLOT_ID,
	LEFT_SLOT_ID,
	RIGHT_SLOT_ID,
	INLINE_SLOT_ID,
] as const;

/**
 * The two slots on pages with a form or private numbers (sign-in, sign-up, Stats, Create ad,
 * My ads, Privacy, 404). They ask only our own ad server, so their ids are none of the auction's:
 * the Prebid module never finds them and never downloads Prebid for them.
 */
export const HOUSE_TOP_SLOT_ID = "ad-house-top";
export const HOUSE_BOTTOM_SLOT_ID = "ad-house-bottom";
export const HOUSE_SLOT_IDS = [
	HOUSE_TOP_SLOT_ID,
	HOUSE_BOTTOM_SLOT_ID,
] as const;

/**
 * The house banner size: the reader banner's tiers without the 970 leaderboard, which our ad
 * server has no creatives for (it serves 320×50, 300×250 and 728×90).
 */
export function houseBannerSizesFor(viewportWidth: number): SizeStr[] {
	const sizes = bannerSizesFor(viewportWidth);
	return sizes === WIDE_BANNER_SIZES ? MEDIUM_BANNER_SIZES : sizes;
}
