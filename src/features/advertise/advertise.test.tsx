import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OFFLINE_TEXT, WAKE_UP_TEXT } from "@/components/wakeUpText";
import { SUMMARY_WINDOW_DAYS } from "@/config/analytics";
import { COLD_START_HINT_MS } from "@/config/timing";
import { MY_ADS_TEXT } from "@/features/myAds/myAdsText";
import { PATHS } from "@/routes/paths";
import { useAuth } from "@/store/auth";
import AdvertisePage from "./AdvertisePage";
import { AD_FORMATS } from "./adFormats";
import {
	audienceErrorMessage,
	fetchAudienceSummary,
	SummaryRequestError,
} from "./api";
import {
	ADVERTISE_TEXT,
	AUDIENCE_ERROR_TEXT,
	FORMAT_TEXT,
	STEPS,
	WHO_SEES_ADS,
} from "./text";

const SUMMARY = {
	from: "2026-12-03",
	to: "2026-12-09",
	pageViews: 1240,
	auctions: 980,
	bids: 3189,
	wins: 412,
};

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const fetchMock = vi.fn<(input: RequestInfo | URL) => Promise<Response>>();

/** A new Response on every call: a body can be read only once, and the page may ask again. */
const answerEveryCall = (body: unknown, status?: number) =>
	fetchMock.mockImplementation(() => Promise.resolve(json(body, status)));

/** Retries stay on (the page's own rule), but without the waits between them. */
function renderPage(): QueryClient {
	const client = new QueryClient({
		defaultOptions: { queries: { retryDelay: 0 } },
	});
	render(
		<QueryClientProvider client={client}>
			<MemoryRouter>
				<AdvertisePage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
	return client;
}

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
	// Global state: a test that goes offline must not leave the next one offline
	onlineManager.setOnline(true);
	useAuth.setState({ isLoggedIn: false, isLoading: false, userId: null });
});

describe("fetchAudienceSummary", () => {
	it("returns the summary", async () => {
		fetchMock.mockResolvedValue(json(SUMMARY));
		await expect(fetchAudienceSummary()).resolves.toEqual(SUMMARY);
		expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(
			/\/api\/analytics\/summary$/,
		);
	});

	it.each([503, 429, 500])("throws the status of a %i", async (status) => {
		fetchMock.mockResolvedValue(json({ message: "raw server text" }, status));
		await expect(fetchAudienceSummary()).rejects.toEqual(
			new SummaryRequestError(status),
		);
	});

	it.each([
		["a missing count", { ...SUMMARY, wins: undefined }],
		["a negative count", { ...SUMMARY, bids: -1 }],
		["a fraction", { ...SUMMARY, auctions: 1.5 }],
		["a number as text", { ...SUMMARY, pageViews: "1240" }],
		["no dates", { ...SUMMARY, from: undefined }],
		["an array", [SUMMARY]],
		["null", null],
	])("treats %s as an error, never as zeros", async (_case, body) => {
		fetchMock.mockResolvedValue(json(body));
		await expect(fetchAudienceSummary()).rejects.toEqual(
			new SummaryRequestError(0),
		);
	});
});

describe("fetchAudienceSummary with invalid JSON", () => {
	it("is a wrong-shape error, not a crash", async () => {
		fetchMock.mockResolvedValue(new Response("{", { status: 200 }));
		await expect(fetchAudienceSummary()).rejects.toEqual(
			new SummaryRequestError(0),
		);
	});

	it("the page asks once for a wrong-shape summary: a retry gets the same shape", async () => {
		answerEveryCall([SUMMARY]);
		renderPage();
		expect(await screen.findByRole("alert")).toHaveTextContent(
			AUDIENCE_ERROR_TEXT.unavailable,
		);
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});

describe("audienceErrorMessage", () => {
	it("tells a rate-limited visitor to wait", () => {
		expect(audienceErrorMessage(new SummaryRequestError(429))).toBe(
			AUDIENCE_ERROR_TEXT.busy,
		);
	});

	it.each([
		new SummaryRequestError(503),
		new SummaryRequestError(0),
		new TypeError("Failed to fetch"),
	])("shows one plain message for anything else (%s)", (error) => {
		expect(audienceErrorMessage(error)).toBe(AUDIENCE_ERROR_TEXT.unavailable);
	});
});

describe("AdvertisePage", () => {
	it("shows the audience totals with the window's dates", async () => {
		answerEveryCall(SUMMARY);
		renderPage();

		const list = await screen.findByRole("list", {
			name: ADVERTISE_TEXT.audienceList,
		});
		const tiles = within(list).getAllByRole("listitem");
		expect(tiles.map((t) => t.textContent)).toEqual([
			`${ADVERTISE_TEXT.pageViews}1,240`,
			`${ADVERTISE_TEXT.auctions}980`,
			`${ADVERTISE_TEXT.bids}3,189`,
			`${ADVERTISE_TEXT.wins}412`,
		]);
		expect(screen.getByText("3 Dec – 9 Dec 2026")).toBeInTheDocument();
		expect(
			screen.getByText(
				"One auction fills several ad slots, so there can be more wins than auctions.",
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(ADVERTISE_TEXT.audienceSub, { exact: false }),
		).toBeInTheDocument();
	});

	it("names the backend's summary window in the subtitle and the list label", () => {
		expect(ADVERTISE_TEXT.audienceSub).toContain(
			`last ${SUMMARY_WINDOW_DAYS} days`,
		);
		expect(ADVERTISE_TEXT.audienceList).toContain(
			`last ${SUMMARY_WINDOW_DAYS} days`,
		);
		// A tripwire: the backend owns this number, so changing it here must be a deliberate edit
		expect(SUMMARY_WINDOW_DAYS).toBe(7);
	});

	it("shows large totals in short form", async () => {
		answerEveryCall({ ...SUMMARY, pageViews: 2_147_483_647, wins: 1 });
		renderPage();

		const list = await screen.findByRole("list", {
			name: ADVERTISE_TEXT.audienceList,
		});
		expect(within(list).getByText("2.1B")).toBeInTheDocument();
	});

	it("says loading while the request runs, and why it is slow after a while", () => {
		vi.useFakeTimers();
		fetchMock.mockReturnValue(new Promise<Response>(() => {}));
		renderPage();

		expect(screen.getByText(ADVERTISE_TEXT.loading)).toBeInTheDocument();
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS - 1));
		expect(screen.queryByText(ADVERTISE_TEXT.wakeUp)).not.toBeInTheDocument();
		act(() => vi.advanceTimersByTime(1));
		expect(screen.getByText(ADVERTISE_TEXT.wakeUp)).toBeInTheDocument();
		// The page's own words, not the generic notice
		expect(screen.queryByText(WAKE_UP_TEXT)).not.toBeInTheDocument();
		// Formats and steps do not wait for the numbers
		expect(
			screen.getByRole("heading", { name: ADVERTISE_TEXT.formatsTitle }),
		).toBeInTheDocument();
	});

	it("offline: says so at once in a reserved line, and loads once back online", async () => {
		answerEveryCall(SUMMARY);
		onlineManager.setOnline(false);
		renderPage();

		const line = screen.getByText(OFFLINE_TEXT);
		expect(line).toHaveClass("min-h-10");
		expect(fetchMock).not.toHaveBeenCalled();

		act(() => onlineManager.setOnline(true));
		expect(
			await screen.findByRole("list", { name: ADVERTISE_TEXT.audienceList }),
		).toBeInTheDocument();
		expect(screen.queryByText(OFFLINE_TEXT)).not.toBeInTheDocument();
	});

	it("after load the empty notice keeps no reserved height under the tiles", async () => {
		answerEveryCall(SUMMARY);
		renderPage();
		await screen.findByRole("list", { name: ADVERTISE_TEXT.audienceList });

		const notice = document.querySelector('output[aria-live="polite"]');
		expect(notice).toBeEmptyDOMElement();
		expect(notice).not.toHaveClass("min-h-10");
	});

	it("says «New site» instead of zeros when nothing happened in the window", async () => {
		answerEveryCall({
			...SUMMARY,
			pageViews: 0,
			auctions: 0,
			bids: 0,
			wins: 0,
		});
		renderPage();

		expect(
			await screen.findByText(ADVERTISE_TEXT.emptyTitle),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("list", { name: ADVERTISE_TEXT.audienceList }),
		).not.toBeInTheDocument();
		// The window is still named, so «New site» reads as «nothing yet», not as broken
		expect(screen.getByText("3 Dec – 9 Dec 2026")).toBeInTheDocument();
	});

	it("shows the counts it has even without page views, not «New site»", async () => {
		answerEveryCall({
			...SUMMARY,
			pageViews: 0,
			auctions: 5,
			bids: 20,
			wins: 2,
		});
		renderPage();

		const list = await screen.findByRole("list", {
			name: ADVERTISE_TEXT.audienceList,
		});
		expect(within(list).getAllByRole("listitem")[2]).toHaveTextContent(
			`${ADVERTISE_TEXT.bids}20`,
		);
		expect(
			screen.queryByText(ADVERTISE_TEXT.emptyTitle),
		).not.toBeInTheDocument();
	});

	it("a retry that fails again brings the error and «Try again» back", async () => {
		answerEveryCall({}, 429);
		renderPage();

		fireEvent.click(
			await screen.findByRole("button", { name: ADVERTISE_TEXT.retry }),
		);
		expect(await screen.findByRole("alert")).toHaveTextContent(
			AUDIENCE_ERROR_TEXT.busy,
		);
		expect(
			screen.getByRole("button", { name: ADVERTISE_TEXT.retry }),
		).toBeInTheDocument();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("shows an error with «Try again», and the numbers after a successful retry", async () => {
		// A 5xx is tried three times in all before the error shows
		const down = () => json({ message: "Summary unavailable" }, 503);
		fetchMock
			.mockResolvedValueOnce(down())
			.mockResolvedValueOnce(down())
			.mockResolvedValueOnce(down());
		let answer: (res: Response) => void = () => {};
		fetchMock.mockImplementationOnce(
			() =>
				new Promise<Response>((resolve) => {
					answer = resolve;
				}),
		);
		renderPage();

		expect(await screen.findByRole("alert")).toHaveTextContent(
			AUDIENCE_ERROR_TEXT.unavailable,
		);
		expect(fetchMock).toHaveBeenCalledTimes(3);
		expect(screen.queryByText("Summary unavailable")).not.toBeInTheDocument();
		// The rest of the page still works
		expect(
			screen.getAllByRole("link", { name: ADVERTISE_TEXT.createAd }),
		).toHaveLength(2);

		const retry = screen.getByRole("button", { name: ADVERTISE_TEXT.retry });
		retry.focus();
		fireEvent.click(retry);
		// While it runs: the skeleton again, a status for screen readers, focus on the heading
		const heading = screen.getByRole("heading", {
			name: ADVERTISE_TEXT.audienceTitle,
		});
		expect(heading).toHaveFocus();
		expect(await screen.findByText(ADVERTISE_TEXT.loading)).toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		expect(fetchMock).toHaveBeenCalledTimes(4);

		await act(async () => answer(json(SUMMARY)));
		expect(
			await screen.findByRole("list", { name: ADVERTISE_TEXT.audienceList }),
		).toBeInTheDocument();
		expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		expect(heading).toHaveFocus();
		expect(screen.queryByText(ADVERTISE_TEXT.loading)).not.toBeInTheDocument();
	});

	it.each([
		[503, "unavailable"],
		[429, "rate-limited"],
	])(
		"keeps the numbers it has when a later refresh fails (%i, %s)",
		async (status) => {
			fetchMock
				.mockResolvedValueOnce(json(SUMMARY))
				// A fresh Response per call: a body can be read only once
				.mockImplementation(() => Promise.resolve(json({}, status)));
			const client = renderPage();
			await screen.findByRole("list", { name: ADVERTISE_TEXT.audienceList });

			await act(() => client.refetchQueries());
			// The refresh really failed: the query holds an error next to the old data
			await waitFor(() =>
				expect(client.getQueryState(["audience-summary"])?.status).toBe(
					"error",
				),
			);

			expect(
				screen.getByRole("list", { name: ADVERTISE_TEXT.audienceList }),
			).toBeInTheDocument();
			expect(screen.queryByRole("alert")).not.toBeInTheDocument();
		},
	);

	it("shows a zero for wins when there were views but no wins, not «New site»", async () => {
		answerEveryCall({
			...SUMMARY,
			pageViews: 50,
			auctions: 40,
			bids: 120,
			wins: 0,
		});
		renderPage();

		const list = await screen.findByRole("list", {
			name: ADVERTISE_TEXT.audienceList,
		});
		expect(within(list).getAllByRole("listitem")[3]).toHaveTextContent(
			`${ADVERTISE_TEXT.wins}0`,
		);
		expect(
			screen.queryByText(ADVERTISE_TEXT.emptyTitle),
		).not.toBeInTheDocument();
	});

	it("tells a rate-limited visitor to wait a minute", async () => {
		answerEveryCall({}, 429);
		renderPage();

		expect(await screen.findByRole("alert")).toHaveTextContent(
			AUDIENCE_ERROR_TEXT.busy,
		);
		// A 4xx will not pass on retry: asked once, not three times
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it("says on which pages the auction runs, not on every page view", () => {
		fetchMock.mockReturnValue(new Promise<Response>(() => {}));
		renderPage();
		const steps = screen.getByRole("region", {
			name: ADVERTISE_TEXT.stepsTitle,
		});
		// Literal text, not the constant, so a changed claim fails here
		expect(steps).toHaveTextContent(
			"On the news pages, About, Advertise and Ad Demo, a Prebid auction runs between the bidders and your line item.",
		);
		expect(steps).toHaveTextContent(
			"The winner showsAdTell ads, yours included, win the slot before other bidders. If several fit, the one with the highest CPM is shown. Wins and CPM land in Stats.",
		);
		expect(document.body).not.toHaveTextContent(/best bid|highest bid/i);
		expect(document.body).not.toHaveTextContent("Every page view");
		expect(document.body).not.toHaveTextContent("for every view");
	});

	it("has one h1, a section per block and the three formats and steps", () => {
		fetchMock.mockReturnValue(new Promise<Response>(() => {}));
		renderPage();

		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		for (const title of [
			ADVERTISE_TEXT.audienceTitle,
			ADVERTISE_TEXT.formatsTitle,
			ADVERTISE_TEXT.stepsTitle,
		]) {
			expect(screen.getByRole("region", { name: title })).toBeInTheDocument();
		}
		const formats = screen.getByRole("list", {
			name: ADVERTISE_TEXT.formatsList,
		});
		for (const format of AD_FORMATS) {
			expect(
				within(formats).getByRole("heading", {
					name: FORMAT_TEXT[format.id].name,
				}),
			).toBeInTheDocument();
		}
		for (const step of STEPS) {
			expect(
				screen.getByRole("heading", { name: step.title }),
			).toBeInTheDocument();
		}
	});

	it("sends both calls to action to the form and the secondary one to Ad Demo", () => {
		fetchMock.mockReturnValue(new Promise<Response>(() => {}));
		renderPage();

		const ctas = screen.getAllByRole("link", { name: ADVERTISE_TEXT.createAd });
		expect(ctas).toHaveLength(2);
		for (const cta of ctas) expect(cta).toHaveAttribute("href", PATHS.createAd);
		expect(
			screen.getByRole("link", { name: ADVERTISE_TEXT.seeAuction }),
		).toHaveAttribute("href", PATHS.adDemo);
		// A link styled as a button, not a button inside a link
		expect(screen.queryAllByRole("button")).toHaveLength(0);
	});
});

it("AdvertisePage says who sees an ad, in the words of My ads", () => {
	fetchMock.mockReturnValue(new Promise<Response>(() => {}));
	renderPage();
	expect(
		screen.getByText(
			"The site owner's ads are shown to everyone. Any other ad is shown only in the account that created it, while signed in.",
		),
	).toBeInTheDocument();
	expect(MY_ADS_TEXT.statesHint).toContain(WHO_SEES_ADS);
});

describe("AdvertisePage calls to action by session", () => {
	const ctaTexts = () =>
		screen.getAllByRole("link", { name: /create/i }).map((l) => l.textContent);

	it("a signed-in reader gets «Create an ad» and no sign-in advice", () => {
		fetchMock.mockReturnValue(new Promise<Response>(() => {}));
		useAuth.setState({ isLoggedIn: true, isLoading: false, userId: "u1" });
		renderPage();

		expect(ctaTexts()).toEqual(["Create an ad", "Create an ad"]);
		expect(
			screen.getByRole("heading", { name: ADVERTISE_TEXT.ctaTitleSignedIn }),
		).toBeInTheDocument();
		expect(
			screen.getByText(ADVERTISE_TEXT.ctaTextSignedIn),
		).toBeInTheDocument();
		expect(screen.queryByText(ADVERTISE_TEXT.ctaText)).not.toBeInTheDocument();
	});

	it.each([
		["a guest", { isLoggedIn: false, isLoading: false }],
		[
			"a reader whose session is still being checked",
			{ isLoggedIn: false, isLoading: true },
		],
	])("%s gets the guest texts", (_, state) => {
		fetchMock.mockReturnValue(new Promise<Response>(() => {}));
		useAuth.setState({ ...state, userId: null });
		renderPage();

		expect(ctaTexts()).toEqual([
			ADVERTISE_TEXT.createAd,
			ADVERTISE_TEXT.createAd,
		]);
		expect(
			screen.getByRole("heading", { name: ADVERTISE_TEXT.ctaTitle }),
		).toBeInTheDocument();
		expect(screen.getByText(ADVERTISE_TEXT.ctaText)).toBeInTheDocument();
		expect(
			screen.queryByText(ADVERTISE_TEXT.ctaTextSignedIn),
		).not.toBeInTheDocument();
	});
});
