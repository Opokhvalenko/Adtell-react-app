import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import AdDemo, { AD_DEMO_TEXT } from "./AdDemo";
import { GOOGLE_TEST_AD_TEXT } from "./GoogleTestAd";

const requestAndDisplay = vi.hoisted(() => vi.fn<() => Promise<void>>());
const initAds = vi.hoisted(() => vi.fn<() => Promise<void>>());

vi.mock("virtual:ads-module", async () => ({
	...(await vi.importActual<object>("@/test/mocks/virtual-ads-module")),
	initAds,
	requestAndDisplay,
}));
vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

// Not under test: the slots need IntersectionObserver, the stats read the ad log
vi.mock("./DemoSlots", () => ({ default: () => null }));
vi.mock("./AuctionStats", () => ({ default: () => null }));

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
			).toBeEnabled(),
		);
		expect(requestAndDisplay).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("alert")).toBeNull();
		expect(reportError).not.toHaveBeenCalled();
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
