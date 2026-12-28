/**
 * The Google test ad on Ad Demo and its page, `public/google-ad.html`. That page is static and
 * cannot import these values, so `src/test/googleAdPage.test.ts` checks that it holds the same.
 */

/**
 * A second address of the same Vercel project. Google's tag needs `allow-same-origin`, and that
 * flag is safe only when the frame's origin is not the site's own: on this host every path
 * except the page redirects to the site (`vercel.json`).
 */
export const GOOGLE_AD_ORIGIN = "https://adtell-ads.vercel.app";
/** The site that frames the page: the only origin the page talks to. */
export const GOOGLE_AD_PARENT_ORIGIN = "https://adtell-react-app.vercel.app";
/** Always the full address: a relative one would load the page on the site's own origin. */
export const GOOGLE_AD_SRC = `${GOOGLE_AD_ORIGIN}/google-ad.html`;
export const GOOGLE_AD_SANDBOX =
	"allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox";

/** Google's public sample unit (the GPT get-started guide), one 300×250 ad. */
export const GOOGLE_AD_UNIT = "/6355419/Travel/Europe/France/Paris";
export const GOOGLE_AD_SIZE = { width: 300, height: 250 } as const;
/** How long the page waits for Google's answer before it reports «blocked». */
export const GOOGLE_AD_WAIT_MS = 8000;
/** Time for the frame and its page to load before the page's own wait starts. */
const FRAME_LOAD_ALLOWANCE_MS = 4000;
/**
 * How long Ad Demo waits for an answer before it shows «blocked» itself: a frame that never loads
 * (an ad blocker, no network) cannot send «blocked».
 */
export const GOOGLE_AD_FRAME_WAIT_MS =
	GOOGLE_AD_WAIT_MS + FRAME_LOAD_ALLOWANCE_MS;

const PREFIX = "adtell:google-ad:";
export const GOOGLE_AD_STATES = [
	"loading",
	"shown",
	"empty",
	"blocked",
] as const;
export type GoogleAdState = (typeof GOOGLE_AD_STATES)[number];
/** What the page posts to the site, one per state. */
export const GOOGLE_AD_MESSAGE: Record<GoogleAdState, string> = {
	loading: `${PREFIX}loading`,
	shown: `${PREFIX}shown`,
	empty: `${PREFIX}empty`,
	blocked: `${PREFIX}blocked`,
};
/** The one message the page accepts from the site. */
export const GOOGLE_AD_REFRESH = `${PREFIX}refresh`;

/** The state a message from the page names, or undefined for anything else. */
export function googleAdStateOf(data: unknown): GoogleAdState | undefined {
	return GOOGLE_AD_STATES.find((state) => GOOGLE_AD_MESSAGE[state] === data);
}
