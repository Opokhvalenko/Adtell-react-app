import { SUMMARY_WINDOW_DAYS } from "@/config/analytics";

/** Who sees an ad: said on Advertise and on My ads. */
export const WHO_SEES_ADS =
	"The site owner's ads are shown to everyone. Any other ad is shown only in the account that created it, while signed in.";

/** Under the numbers of Advertise and Stats: 2,986 wins of 1,394 auctions look like a mistake without it. */
export const WINS_NOTE =
	"One auction fills several ad slots, so there can be more wins than auctions.";

/** Every visible text of the Advertise page. */
export const ADVERTISE_TEXT = {
	eyebrow: "For advertisers",
	title: "Advertise on AdTell",
	lead: "Put your banner next to tech news. Bidders compete in a live Prebid auction on the news pages, and you can follow bids and wins in Stats.",
	createAd: "Create your first ad",
	seeAuction: "See a live auction",

	audienceTitle: "Audience",
	// Not audited reach: the event route is public and counts the author's own visits too
	audienceSub: `Demo traffic, last ${SUMMARY_WINDOW_DAYS} days`,
	audienceList: `Audience totals, last ${SUMMARY_WINDOW_DAYS} days`,
	pageViews: "Page views",
	auctions: "Auctions",
	bids: "Bids",
	wins: "Wins",
	loading: "Loading audience numbers",
	emptyTitle: "New site",
	emptyText: "Numbers appear after the first auctions.",
	retry: "Try again",
	wakeUp:
		"The demo server runs on free hosting and is waking up, so the numbers can take up to a minute.",

	formatsTitle: "Formats",
	formatsSub:
		"The same sizes the auction asks bidders for. Previews are not to scale.",
	formatsList: "Ad formats",

	stepsTitle: "How it works",
	stepsSub: "Three steps from upload to your first impression.",

	ctaTitle: "Ready to run your first ad?",
	ctaText: "Sign in with the demo account or create your own.",

	// A signed-in reader needs no sign-in advice
	createAdSignedIn: "Create an ad",
	ctaTitleSignedIn: "Ready to run an ad?",
	ctaTextSignedIn: "Open the form, or see your ads in My ads.",
} as const;

/** Name and placement of each ad format, by its id in AD_FORMATS. */
export const FORMAT_TEXT = {
	leaderboard: {
		name: "Leaderboard",
		where: "Top of every reader page.",
	},
	"medium-rectangle": {
		name: "Medium rectangle",
		where: "Beside the content on wide screens, inside the feed on phones.",
	},
	"mobile-banner": {
		name: "Mobile banner",
		where: "Top of the page on phones.",
	},
} as const;

export type AdFormatId = keyof typeof FORMAT_TEXT;

export const AUDIENCE_ERROR_TEXT = {
	busy: "Too many requests. Try again in a minute.",
	unavailable: "Audience numbers are unavailable right now.",
} as const;

export type Step = { title: string; text: string };

export const STEPS: readonly Step[] = [
	{
		title: "Upload a creative",
		text: "Pick a size, set min and max CPM, geo and a daily cap.",
	},
	{
		title: "Bidders compete",
		text: "On the news pages, About, Advertise and Ad Demo, a Prebid auction runs between the bidders and your line item.",
	},
	{
		title: "The winner shows",
		// Keep in step with `pickWinner` in modules/prebid.auction.js (the highest bid can lose) and
		// with the ad server, which offers the dearest of its ads that fit
		text: "AdTell ads, yours included, win the slot before other bidders. If several fit, the one with the highest CPM is shown. Wins and CPM land in Stats.",
	},
];
