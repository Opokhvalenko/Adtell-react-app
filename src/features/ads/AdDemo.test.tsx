import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import AdDemo, { AD_DEMO_TEXT } from "./AdDemo";
import { AUCTION_TEXT } from "./auctionText";
import { GOOGLE_TEST_AD_TEXT } from "./GoogleTestAd";

const requestAndDisplay = vi.hoisted(() => vi.fn<() => Promise<void>>());
const initAds = vi.hoisted(() => vi.fn<() => Promise<void>>());

vi.mock("virtual:ads-module", async () => ({
	...(await vi.importActual<object>("@/test/mocks/virtual-ads-module")),
	initAds,
	requestAndDisplay,
}));
vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

// Not under test: the slots need IntersectionObserver
vi.mock("./DemoSlots", () => ({ default: () => null }));

async function startAuction(): Promise<void> {
	render(<AdDemo />);
	fireEvent.click(
		await screen.findByRole("button", { name: AD_DEMO_TEXT.runAgain }),
	);
}

describe("AdDemo auction run", () => {
	beforeEach(() => {
		requestAndDisplay.mockReset();
		initAds.mockReset().mockResolvedValue();
		vi.mocked(reportError).mockClear();
	});

	it("shows the error and reports a failed auction once", async () => {
		const failure = new Error("auction failed");
		requestAndDisplay.mockRejectedValue(failure);

		await startAuction();

		expect(await screen.findByRole("alert")).toHaveTextContent(
			AD_DEMO_TEXT.runFailed,
		);
		expect(reportError).toHaveBeenCalledTimes(1);
		expect(reportError).toHaveBeenCalledWith(failure, { where: "AdDemo:run" });
	});

	it("reports nothing when the auction finishes", async () => {
		requestAndDisplay.mockResolvedValue();

		await startAuction();

		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: AD_DEMO_TEXT.runAgain }),
			).not.toHaveAttribute("aria-disabled"),
		);
		expect(requestAndDisplay).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("alert")).toBeNull();
		expect(reportError).not.toHaveBeenCalled();
	});
});

describe("AdDemo button while an auction runs", () => {
	beforeEach(() => {
		requestAndDisplay.mockReset();
		initAds.mockReset().mockResolvedValue();
	});

	it("stays focusable and starts one auction", async () => {
		let finish = () => {};
		requestAndDisplay.mockReturnValue(
			new Promise<void>((resolve) => {
				finish = resolve;
			}),
		);
		await startAuction();
		await waitFor(() => expect(requestAndDisplay).toHaveBeenCalledTimes(1));

		// `disabled` would drop the keyboard focus of the pressed button in a browser
		const button = screen.getByRole("button", { name: AD_DEMO_TEXT.runAgain });
		expect(button).toBeEnabled();
		expect(button).toHaveAttribute("aria-disabled", "true");
		fireEvent.click(button);

		finish();
		await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
		// The press made meanwhile started nothing, neither then nor after the end
		expect(requestAndDisplay).toHaveBeenCalledTimes(1);
	});

	it("is the only one for the auction: no «Refresh» beside it", async () => {
		render(<AdDemo />);
		await screen.findByRole("button", { name: AD_DEMO_TEXT.runAgain });
		expect(
			screen.getAllByRole("button").map((button) => button.textContent),
		).toEqual([
			AD_DEMO_TEXT.runAgain,
			AUCTION_TEXT.showLog,
			GOOGLE_TEST_AD_TEXT.load,
		]);
	});
});

/** One event of the ad module, as `logAdEvent` sends it. */
function prebid(type: string, auctionId?: string) {
	act(() => {
		window.dispatchEvent(
			new CustomEvent("ads:prebid", {
				detail: { ts: 1, type, payload: { auctionId } },
			}),
		);
	});
}

describe("AdDemo says when the auction is over", () => {
	beforeEach(() => {
		requestAndDisplay.mockReset().mockResolvedValue();
		initAds.mockReset().mockResolvedValue();
	});

	const FINISHED = /^Bidding finished at \d{2}:\d{2}:\d{2}\.$/;
	const status = () => screen.getByRole("status").textContent;
	const press = async () => {
		const button = screen.getByRole("button", { name: AD_DEMO_TEXT.runAgain });
		fireEvent.click(button);
		await waitFor(() => expect(button).not.toHaveAttribute("aria-disabled"));
	};

	it("not when the auction is only started: at the end of that very auction", async () => {
		await startAuction();
		await waitFor(() => expect(requestAndDisplay).toHaveBeenCalledTimes(1));
		expect(status()).toBe("");
		prebid("hb:auctionInit", "a1");
		prebid("hb:auctionEnd", "other");
		prebid("hb:auctionEnd");
		expect(status()).toBe("");
		prebid("hb:auctionEnd", "a1");
		expect(status()).toMatch(FINISHED);
	});

	it("one state at a time: waiting, live, finished, and live again on the next run", async () => {
		const states = [AUCTION_TEXT.waiting, AUCTION_TEXT.live];
		const shown = () => states.filter((text) => screen.queryByText(text));
		render(<AdDemo />);
		await screen.findByRole("button", { name: AD_DEMO_TEXT.runAgain });
		const line = screen.getByRole("status");
		expect(shown()).toEqual([AUCTION_TEXT.waiting]);

		await press();
		prebid("hb:auctionInit", "a1");
		expect(shown()).toEqual([AUCTION_TEXT.live]);
		expect(status()).toBe("");

		prebid("hb:auctionEnd", "a1");
		expect(shown()).toEqual([]);
		// Neither the word nor its dot: the line has only the status in it
		expect(line.parentElement?.children).toHaveLength(1);
		expect(status()).toMatch(FINISHED);

		await press();
		expect(shown()).toEqual([AUCTION_TEXT.live]);
		expect(document.querySelector(".animate-ping")).not.toBeNull();
		expect(status()).toBe("");
		// The same element all along: a screen reader reads only what changes in it
		expect(screen.getByRole("status")).toBe(line);
	});

	it("nothing about the page's own first auction", async () => {
		render(<AdDemo />);
		await screen.findByRole("button", { name: AD_DEMO_TEXT.runAgain });
		prebid("hb:auctionInit", "first");
		prebid("hb:auctionEnd", "first");
		expect(status()).toBe("");
	});

	it("a press while an auction runs waits for its own, and each press is read out anew", async () => {
		await startAuction();
		await waitFor(() => expect(requestAndDisplay).toHaveBeenCalledTimes(1));
		prebid("hb:auctionInit", "a1");
		await press();
		// The module queued the second auction: the end of the first is not its end
		prebid("hb:auctionEnd", "a1");
		expect(status()).toBe("");
		prebid("hb:auctionInit", "a2");
		prebid("hb:auctionEnd", "a2");
		expect(status()).toMatch(FINISHED);
		await press();
		expect(status()).toBe("");
	});

	it("after a failed run only the alert speaks", async () => {
		requestAndDisplay.mockRejectedValue(new Error("auction failed"));
		await startAuction();
		await screen.findByRole("alert");
		prebid("hb:auctionInit", "late");
		prebid("hb:auctionEnd", "late");
		expect(status()).toBe("");
	});

	it("an event without a detail does not break the page", async () => {
		await startAuction();
		act(() => {
			window.dispatchEvent(new CustomEvent("ads:prebid"));
		});
		expect(status()).toBe("");
	});
});

describe("AdDemo page load", () => {
	beforeEach(() => {
		initAds.mockReset();
		vi.mocked(reportError).mockClear();
	});
	// The failed-load test stubs `window.location`; later tests must get the real one
	afterEach(() => vi.restoreAllMocks());

	it("says «Run again» once the page's own auction ran, with no click", async () => {
		initAds.mockResolvedValue();
		render(<AdDemo />);

		expect(
			await screen.findByRole("button", { name: AD_DEMO_TEXT.runAgain }),
		).toBeEnabled();
		expect(initAds).toHaveBeenCalledTimes(1);
		expect(requestAndDisplay).not.toHaveBeenCalled();
	});

	it("offers «Reload page», not «Initializing…», when the ad module fails to load", async () => {
		const failure = new Error("prebid.js blocked");
		initAds.mockRejectedValue(failure);
		const reload = vi.fn();
		vi.spyOn(window, "location", "get").mockReturnValue({
			...window.location,
			reload,
		});
		render(<AdDemo />);

		expect(await screen.findByRole("alert")).toHaveTextContent(
			AD_DEMO_TEXT.loadFailed,
		);
		expect(screen.queryByText(AD_DEMO_TEXT.initializing)).toBeNull();
		expect(reportError).toHaveBeenCalledTimes(1);
		expect(reportError).toHaveBeenCalledWith(failure, { where: "AdDemo:load" });
		// No auction will come: neither the words nor their dot, and nothing else in their place
		expect(screen.queryByText(AUCTION_TEXT.waiting)).toBeNull();
		const line = screen.getByRole("status");
		expect(line.parentElement?.children).toHaveLength(1);
		expect(line).toBeEmptyDOMElement();
		fireEvent.click(screen.getByRole("button", { name: AD_DEMO_TEXT.reload }));
		expect(reload).toHaveBeenCalledTimes(1);
	});
});

describe("AdDemo Google test ad", () => {
	it("offers the Google test ad apart from the auction, with no frame until the click", async () => {
		initAds.mockReset().mockResolvedValue();
		render(<AdDemo />);
		await screen.findByRole("button", { name: AD_DEMO_TEXT.runAgain });

		expect(
			screen.getByRole("button", { name: GOOGLE_TEST_AD_TEXT.load }),
		).toBeEnabled();
		expect(document.querySelector("iframe")).toBeNull();
	});
});

describe("AdDemo texts", () => {
	it("names the partners instead of «test bidders»", () => {
		expect(AD_DEMO_TEXT.description).toBe(
			"Run a live Prebid auction with Adtelligent and Bidmatic test accounts and our own ad server, and watch the bids arrive.",
		);
	});
});
