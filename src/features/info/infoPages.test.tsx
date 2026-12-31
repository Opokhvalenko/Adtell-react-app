import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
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
} from "@/config/analytics";
import {
	AUTHOR_LINKEDIN_URL,
	BACKEND_REPO_URL,
	FRONTEND_REPO_URL,
} from "@/config/links";
import { OLD_AD_UID_KEY } from "@/lib/ads/oldAdUid";
import { LAST_HOP_KEY } from "@/lib/leavePage";
import { SCROLL_POSITIONS_KEY } from "@/lib/scrollPositions";
import { SESSION_HINT_KEY } from "@/lib/sessionHint";
import { THEME_STORAGE_KEY } from "@/store/theme";
import {
	SESSION_TTL_MS,
	SID_KEY,
	UID_KEY,
} from "../../../modules/analytics.module.js";
import AboutPage from "./AboutPage";
import { ABOUT_TEXT, PRIVACY_TEXT } from "./infoText";
import PrivacyPage from "./PrivacyPage";

const MS_PER_MINUTE = 60_000;
/**
 * Every outside service that gets visitor or account data on the live site (backend README:
 * Render behind Cloudflare, MongoDB Atlas, Tinybird, Upstash, Grafana Cloud; the site: Vercel,
 * Sentry, Adtelligent, Bidmatic), with the section that names it. A new one goes here and on the page.
 */
const DATA_RECIPIENTS = [
	...[
		"Vercel",
		"Render",
		"Cloudflare",
		"MongoDB Atlas",
		"Tinybird",
		"Upstash",
		"Grafana Cloud",
		"Adtelligent",
		"Bidmatic",
		"Google",
	].map((name) => ({ name, section: PRIVACY_TEXT.othersTitle })),
	{ name: "Sentry", section: PRIVACY_TEXT.errorsTitle },
];

describe("Privacy page", () => {
	it("names every key the app stores in the browser", () => {
		render(<PrivacyPage />);
		for (const key of [
			SESSION_HINT_KEY,
			THEME_STORAGE_KEY,
			ANALYTICS_UID_KEY,
			ANALYTICS_SID_KEY,
			LAST_HOP_KEY,
			SCROLL_POSITIONS_KEY,
		]) {
			expect(screen.getByText(key, { selector: "code" })).toBeInTheDocument();
		}
	});

	it.each(DATA_RECIPIENTS)("names $name in «$section»", ({ name, section }) => {
		render(<PrivacyPage />);
		const region = screen.getByRole("region", { name: section });
		expect(region.textContent).toContain(name);
	});

	it("says Adtelligent's ad server may set its own cookie (AFE-R78)", () => {
		render(<PrivacyPage />);
		const region = screen.getByRole("region", {
			name: PRIVACY_TEXT.othersTitle,
		});
		const item = within(region)
			.getAllByRole("listitem")
			.find((li) => li.textContent?.startsWith("Adtelligent"));
		expect(item).toBeDefined();
		expect(item?.textContent).toContain("Adtelligent's ad server (not ours)");
		expect(item?.textContent).toContain("may set a cookie");
		expect(item?.textContent).toContain("about 3 months");
		expect(item).toHaveTextContent(
			"the browser sends that cookie back with later auction requests",
		);
		expect(region.textContent).not.toContain("no bidder sets its own ids");
	});

	it("says what Bidmatic gets, on which slot, and that its user sync is off", () => {
		render(<PrivacyPage />);
		const region = screen.getByRole("region", {
			name: PRIVACY_TEXT.othersTitle,
		});
		const item = within(region)
			.getAllByRole("listitem")
			.find((li) => li.textContent?.startsWith("Bidmatic"));
		// Literal text, not the constant, so a changed claim fails here
		expect(item).toHaveTextContent(
			"only for one 300×250 slot of each page with an auction: right of the text on screens 1280 px and wider, inside the feed on the front page and under the page elsewhere on narrower ones, and under the banner on Ad Demo at any width",
		);
		expect(item).toHaveTextContent(
			"the page address, your IP address and your browser's user agent",
		);
		expect(item).toHaveTextContent("User syncing is off");
		expect(item).toHaveTextContent(
			"when Bidmatic's ad server (not ours) shows an ad, it may set a cookie in your browser for about 3 months",
		);
		expect(item).toHaveTextContent(
			"the browser sends that cookie back with later auction requests",
		);
	});

	it("says our ad server gets the visitor's country, only to choose an ad, and does not store it", () => {
		render(<PrivacyPage />);
		const region = screen.getByRole("region", {
			name: PRIVACY_TEXT.othersTitle,
		});
		const item = within(region)
			.getAllByRole("listitem")
			.find((li) => li.textContent?.startsWith("Hosting"));
		// Literal text, not the constant, so a changed claim fails here
		expect(item).toHaveTextContent(
			"Vercel also works out your country from your IP address and passes it to our ad server, which uses it only to choose which ad to show; the country is not stored.",
		);
	});

	it("says Google gets a request only after the Ad Demo click, and which cookies it sets", () => {
		render(<PrivacyPage />);
		const region = screen.getByRole("region", {
			name: PRIVACY_TEXT.othersTitle,
		});
		const item = within(region)
			.getAllByRole("listitem")
			.find((li) => li.textContent?.startsWith("Google"));
		// Literal text, not the constant, so a changed claim fails here
		expect(item).toHaveTextContent(
			"gets nothing until you click «Load a Google test ad» on Ad Demo",
		);
		expect(item).toHaveTextContent(
			"one non-personalised ad from Google's public sample unit, in a frame on our second address, adtell-ads.vercel.app",
		);
		expect(item).toHaveTextContent(
			"your IP address and your browser's user agent",
		);
		// Seen on 27.12 in Chromium: __gads and __gpi (adtell-ads.vercel.app), IDE (doubleclick.net), 390 days
		expect(item).toHaveTextContent(
			"Google sets its own cookies if the browser allows third-party cookies: two for adtell-ads.vercel.app and one for doubleclick.net, each for about 13 months",
		);
	});

	it("says which pages run the auction and which ask only our own ad server", () => {
		render(<PrivacyPage />);
		const region = screen.getByRole("region", {
			name: PRIVACY_TEXT.othersTitle,
		});
		expect(region).toHaveTextContent(
			"with each auction on the front page, story pages, About, Advertise and Ad Demo",
		);
		expect(region).toHaveTextContent(
			"sign-in, sign-up, Privacy, the not-found page, Statistics, Create ad and My ads ask only our own ad server, so no ad partner gets a request from them",
		);
	});

	it("says Sentry keeps an approximate location but not the IP address (AFE-R89)", () => {
		render(<PrivacyPage />);
		const region = screen.getByRole("region", {
			name: PRIVACY_TEXT.errorsTitle,
		});
		expect(region.textContent).toContain("Sentry sees your IP address");
		expect(region.textContent).toContain(
			"approximate location (country, region and city)",
		);
		expect(region.textContent).toContain(
			"keeps that location, not the address",
		);
	});

	it("says Vercel resizes the pictures of listed stories, and when the news site sees the reader", () => {
		render(<PrivacyPage />);
		const region = screen.getByRole("region", {
			name: PRIVACY_TEXT.othersTitle,
		});
		const item = within(region)
			.getAllByRole("listitem")
			.find((li) => li.textContent?.startsWith("News images"));
		expect(item?.textContent).toContain(
			"the pictures of the stories listed on the front page and under a story are normally fetched and resized by Vercel",
		);
		expect(item?.textContent).toContain(
			"if Vercel cannot, your browser loads them from the news site, as it does the pictures inside a story",
		);
	});

	it("no page names the removed ad id", () => {
		expect(JSON.stringify([ABOUT_TEXT, PRIVACY_TEXT])).not.toContain(
			OLD_AD_UID_KEY,
		);
	});

	it("takes the retention and session numbers from the code", () => {
		render(<PrivacyPage />);
		expect(
			screen.getByText(
				new RegExp(`deleted after ${EVENT_RETENTION_DAYS} days`),
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				new RegExp(`replaced ${ANALYTICS_SESSION_MINUTES} minutes after`),
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(new RegExp(`kept for ${AD_SERVER_COOKIE_DAYS} days`)),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				new RegExp(`Deleted after ${AD_DELIVERY_RETENTION_HOURS} hours`),
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(new RegExp(`for up to ${STATS_CACHE_MAX_HOURS} hours`)),
		).toBeInTheDocument();
	});

	it("says the demo has no real consent management", () => {
		render(<PrivacyPage />);
		expect(
			screen.getByRole("heading", {
				level: 2,
				name: PRIVACY_TEXT.consentTitle,
			}),
		).toBeInTheDocument();
		expect(screen.getByText(PRIVACY_TEXT.consent)).toBeInTheDocument();
	});
});

describe("the Privacy page and the analytics module agree", () => {
	it("on the stored keys and the visit length", () => {
		expect(ANALYTICS_UID_KEY).toBe(UID_KEY);
		expect(ANALYTICS_SID_KEY).toBe(SID_KEY);
		expect(ANALYTICS_SESSION_MINUTES * MS_PER_MINUTE).toBe(SESSION_TTL_MS);
	});
});

describe("About page", () => {
	it("links both repositories in a new tab", () => {
		render(<AboutPage />);
		const front = screen.getByRole("link", { name: ABOUT_TEXT.frontendRepo });
		const back = screen.getByRole("link", { name: ABOUT_TEXT.backendRepo });
		expect(front).toHaveAttribute("href", FRONTEND_REPO_URL);
		expect(back).toHaveAttribute("href", BACKEND_REPO_URL);
		for (const link of [front, back]) {
			expect(link).toHaveAttribute("target", "_blank");
			expect(link).toHaveAttribute("rel", "noopener noreferrer");
		}
	});

	it("names the author and links her profiles in a new tab", () => {
		render(<AboutPage />);
		expect(screen.getByText("Built by Oksana Pokhvalenko")).toBeInTheDocument();
		for (const [name, href] of [
			["GitHub", "https://github.com/Opokhvalenko"],
			["LinkedIn", "https://www.linkedin.com/in/oksana-pokhvalenko-0a4170320"],
		]) {
			const link = screen.getByRole("link", { name });
			expect(link).toHaveAttribute("href", href);
			expect(link).toHaveAttribute("target", "_blank");
			expect(link.getAttribute("rel")).toContain("noopener");
		}
	});

	it("names both demand partners and the pages that ask only our own ad server", () => {
		render(<AboutPage />);
		const ads = within(screen.getByRole("list"))
			.getAllByRole("listitem")
			.find((item) => item.textContent?.startsWith("Ads"));
		// Literal text, not the constant, so a changed claim fails here
		expect(ads).toHaveTextContent(
			"the front page, story pages, About, Advertise and Ad Demo run a live Prebid.js auction with two demand partners on their test accounts: Adtelligent on every slot and Bidmatic on one 300×250 slot of each page",
		);
		expect(ads).toHaveTextContent(
			"Sign-in, sign-up, Privacy, the not-found page, Statistics, Create ad and My ads show only our own ads",
		);
		expect(ads).not.toHaveTextContent("one demand partner");
		expect(ads).not.toHaveTextContent("test bidders");
	});

	it("says what needs sign-in, and that Ad Demo does not", () => {
		render(<AboutPage />);
		expect(screen.getByRole("list")).toHaveTextContent(
			"sign in to create an ad, see your ads and read the event statistics. The Ad Demo page, where you run the auction yourself, needs no sign-in.",
		);
	});

	it("lists what the site does", () => {
		render(<AboutPage />);
		const list = screen.getByRole("list");
		expect(within(list).getAllByRole("listitem")).toHaveLength(
			ABOUT_TEXT.points.length,
		);
	});
});

describe("the account on Privacy", () => {
	it("says how long it is kept and links to the author, with no e-mail address", () => {
		render(<PrivacyPage />);
		const link = screen.getByRole("link", { name: "LinkedIn" });
		expect(link).toHaveAttribute("href", AUTHOR_LINKEDIN_URL);
		expect(link).toHaveAttribute("rel", "noopener noreferrer");
		expect(link.closest("li")).toHaveTextContent(
			"Your own account is kept while this demo runs. The demo account is shared: ads and saved views its visitors add are removed at a later demo sign-in, once they are 2 hours old, or sooner if there are too many. To have your own account deleted, write to the author on LinkedIn.",
		);
		expect(document.body.innerHTML).not.toMatch(/mailto:|[\w.]+@[\w-]+\.\w/);
	});
});

describe.each([
	{ name: "About", Page: AboutPage, title: ABOUT_TEXT.title },
	{ name: "Privacy", Page: PrivacyPage, title: PRIVACY_TEXT.title },
])("$name page", ({ Page, title }) => {
	it("has one page heading", () => {
		render(<Page />);
		const headings = screen.getAllByRole("heading", { level: 1 });
		expect(headings).toHaveLength(1);
		expect(headings[0]).toHaveTextContent(title);
	});
});

describe("tab title", () => {
	afterEach(() => {
		document.title = "";
	});

	it("comes back when the page closes", () => {
		document.title = "AdTell";
		const { unmount } = render(<AboutPage />);
		expect(document.title).toBe(ABOUT_TEXT.documentTitle);
		unmount();
		expect(document.title).toBe("AdTell");
	});

	it("follows the page when About is swapped for Privacy, then comes back", () => {
		document.title = "AdTell";
		const { rerender, unmount } = render(<AboutPage />);
		expect(document.title).toBe(ABOUT_TEXT.documentTitle);
		rerender(<PrivacyPage />);
		expect(document.title).toBe(PRIVACY_TEXT.documentTitle);
		unmount();
		expect(document.title).toBe("AdTell");
	});
});
