import { AUTHOR_TEXT } from "@/components/AuthorCredit";
import { BRAND_NAME } from "@/components/Logo";
import {
	AD_DELIVERY_RETENTION_HOURS,
	AD_SERVER_COOKIE_DAYS,
	STATS_CACHE_MAX_HOURS,
} from "@/config/adServer";
import {
	ANALYTICS_SESSION_MINUTES,
	ANALYTICS_SID_KEY,
	ANALYTICS_UID_KEY,
	EVENT_RETENTION_DAYS,
	SUMMARY_WINDOW_DAYS,
} from "@/config/analytics";
import { AUTHOR_LINKEDIN_URL } from "@/config/links";
import { LAST_HOP_KEY } from "@/lib/leavePage";
import { SCROLL_POSITIONS_KEY } from "@/lib/scrollPositions";
import { SESSION_HINT_KEY } from "@/lib/sessionHint";
import { pageTitle } from "@/lib/useDocumentTitle";
import { THEME_STORAGE_KEY } from "@/store/theme";

/** One line of a list: a stored key (shown as code) or a plain label, then what it is. */
export type InfoItem = {
	key?: string;
	label?: string;
	text: string;
	/** Ends the text, with a full stop after it. */
	link?: { href: string; label: string };
};

export const ABOUT_TEXT = {
	documentTitle: pageTitle("About"),
	title: `About ${BRAND_NAME}`,
	intro: `${BRAND_NAME} is a portfolio project: a news reader with a working ad stack behind it.`,
	points: [
		{
			label: "News",
			text: `stories are collected from public news feeds by the ${BRAND_NAME} backend and shown here with their source.`,
		},
		{
			label: "Ads",
			text: `the front page, story pages, About, Advertise and Ad Demo run a live Prebid.js auction with two demand partners on their test accounts: Adtelligent on every slot and Bidmatic on one 300×250 slot of each page. Ads that advertisers book in ${BRAND_NAME} itself are served by our own ad server and win the slot first. Sign-in, sign-up, Privacy, the not-found page, Statistics, Create ad and My ads show only our own ads.`,
		},
		{
			label: "For advertisers",
			text: "sign in to create an ad, see your ads and read the event statistics. The Ad Demo page, where you run the auction yourself, needs no sign-in.",
		},
	] satisfies InfoItem[],
	stack:
		"Built with React, TypeScript, Vite and Tailwind CSS on the frontend, and Fastify with MongoDB on the backend.",
	sourceLead: "Source code:",
	frontendRepo: "frontend repository",
	backendRepo: "backend repository",
	demoNote:
		"This is a demo: ads, bids and statistics are not real money, and the demo account is shared by everyone who uses it.",
} as const;

/**
 * Every place the app stores data and every company that receives it. Google is here only for the
 * Ad Demo test ad; Ad Manager in the auction is off (`VITE_ENABLE_GAM` + `VITE_GAM_NETWORK`), and
 * turning it on needs its own line here.
 */
export const PRIVACY_TEXT = {
	documentTitle: pageTitle("Privacy"),
	title: "Privacy",
	intro: `${BRAND_NAME} is a demo, so it keeps as little as it can. This page lists everything it stores and everyone it shares data with.`,
	browserTitle: "In your browser",
	browser: [
		{
			label: "Sign-in",
			text: "the session lives in two cookies the server sets; page scripts cannot read them.",
		},
		{
			key: SESSION_HINT_KEY,
			text: "a marker that this browser has signed in before. It holds only «1».",
		},
		{
			label: "Ad server cookie",
			text: `a random visitor id our ad server sets when it is asked for an ad, kept for ${AD_SERVER_COOKIE_DAYS} days so one ad is not shown to you too often. Page scripts cannot read it.`,
		},
		{ key: THEME_STORAGE_KEY, text: "your light, dark or system choice." },
		{
			key: ANALYTICS_UID_KEY,
			text: "a random id sent with ad events, so the statistics can count unique visitors. It is not the same id as the ad server cookie. The server stores it with the events, without your account, email or IP address.",
		},
		{
			key: ANALYTICS_SID_KEY,
			text: `a random id for one visit. It is replaced ${ANALYTICS_SESSION_MINUTES} minutes after it was made and is gone when you close the tab.`,
		},
		{
			key: LAST_HOP_KEY,
			text: "the last server page this tab opened and when, so the app notices if that page sends it straight back. Gone when you close the tab.",
		},
		{
			key: SCROLL_POSITIONS_KEY,
			text: "how far down you had scrolled each page opened in this tab, so Back returns you to the same place. Gone when you close the tab.",
		},
	] satisfies InfoItem[],
	serverTitle: "On our server",
	server: [
		{
			label: "Your account",
			text: "email and password hash, the ads and images you create, and the Statistics views you saved. Each sign-in also keeps a hash of its session token until the session expires. Your own account is kept while this demo runs. The demo account is shared: ads and saved views its visitors add are removed at a later demo sign-in, once they are 2 hours old, or sooner if there are too many. To have your own account deleted, write to the author on",
			link: { href: AUTHOR_LINKEDIN_URL, label: AUTHOR_TEXT.linkedin },
		},
		{
			label: "Ads shown",
			text: `the visitor id from the ad server cookie, which of our ads you saw and when. Deleted after ${AD_DELIVERY_RETENTION_HOURS} hours.`,
		},
		{
			label: "Ad events",
			text: `page views, loads of the ad module, auctions, bids and wins, with the page address (its query and anchor included), the page you came from and the visitor and visit ids above (${ANALYTICS_UID_KEY}, ${ANALYTICS_SID_KEY}). They are deleted after ${EVENT_RETENTION_DAYS} days.`,
		},
	] satisfies InfoItem[],
	errorsTitle: "Error reports",
	errors:
		"If the site breaks, an error report may go to Sentry. The app does not add your IP address, and before the report leaves your browser it removes cookies, passwords, tokens, emails and the query part of addresses. The report keeps the name of your browser and system. Sentry sees your IP address when the report arrives and works out your approximate location (country, region and city) from it. The report keeps that location, not the address.",
	othersTitle: "Other companies",
	others: [
		{
			label: "Hosting",
			text: "Vercel serves this site and Render runs its backend, with its traffic passing through Cloudflare. Like any web host, they see your IP address and browser with each request, and the backend's request log keeps the IP address. Vercel also works out your country from your IP address and passes it to our ad server, which uses it only to choose which ad to show; the country is not stored.",
		},
		{
			label: "Data storage",
			text: "MongoDB Atlas holds the account and ad data listed above, and Tinybird holds the ad events.",
		},
		{
			label: "Statistics cache",
			text: `Upstash keeps the Statistics totals (counts by day, event and ad partner, and the ${SUMMARY_WINDOW_DAYS}-day totals) for up to ${STATS_CACHE_MAX_HOURS} hours. They have no ids, addresses or account data.`,
		},
		{
			label: "Monitoring",
			text: "Grafana Cloud receives the backend's logs, traces and metrics. IP addresses, cookies, browser names, database values and the query part of addresses are removed before they leave the server.",
		},
		{
			label: "Adtelligent",
			text: "a test ad bidder, gets the page address, your IP address and your browser's user agent with each auction on the front page, story pages, About, Advertise and Ad Demo. User syncing is off, but when Adtelligent's ad server (not ours) shows an ad, it may set a cookie in your browser for about 3 months, if the browser allows third-party cookies, and the browser sends that cookie back with later auction requests.",
		},
		{
			label: "Bidmatic",
			text: "a second test ad bidder, is asked only for one 300×250 slot of each page with an auction: right of the text on screens 1280 px and wider, inside the feed on the front page and under the page elsewhere on narrower ones, and under the banner on Ad Demo at any width. It gets the page address, your IP address and your browser's user agent, and also the page's height, how far the slot is from view, how long the page has been open and whether its tab is visible. User syncing is off, but when Bidmatic's ad server (not ours) shows an ad, it may set a cookie in your browser for about 3 months, if the browser allows third-party cookies, and the browser sends that cookie back with later auction requests.",
		},
		{
			label: "Google",
			text: "gets nothing until you click «Load a Google test ad» on Ad Demo. Then your browser asks Google for one non-personalised ad from Google's public sample unit, in a frame on our second address, adtell-ads.vercel.app. Google gets that address, your IP address and your browser's user agent. Even for this ad, Google sets its own cookies if the browser allows third-party cookies: two for adtell-ads.vercel.app and one for doubleclick.net, each for about 13 months.",
		},
		{
			label: "Pages without an auction",
			text: "sign-in, sign-up, Privacy, the not-found page, Statistics, Create ad and My ads ask only our own ad server, so no ad partner gets a request from them.",
		},
		{
			label: "News images",
			text: "the pictures of the stories listed on the front page and under a story are normally fetched and resized by Vercel; if Vercel cannot, your browser loads them from the news site, as it does the pictures inside a story. The news site then sees your IP address and browser, but not which page you are on.",
		},
	] satisfies InfoItem[],
	consentTitle: "Consent",
	consent:
		"This demo has no real consent management: a stub tells ad partners that GDPR does not apply. A production site would need a real consent tool before showing personalised ads.",
} as const;
