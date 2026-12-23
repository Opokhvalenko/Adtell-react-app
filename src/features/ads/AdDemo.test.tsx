import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import AdDemo, { AD_DEMO_TEXT } from "./AdDemo";

const requestAndDisplay = vi.hoisted(() => vi.fn<() => Promise<void>>());

vi.mock("virtual:ads-module", async () => ({
	...(await vi.importActual<object>("@/test/mocks/virtual-ads-module")),
	requestAndDisplay,
}));
vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

// Not under test: the slots need IntersectionObserver, the stats read the ad log
vi.mock("./DemoSlots", () => ({ default: () => null }));
vi.mock("./AuctionStats", () => ({ default: () => null }));

async function startAuction(): Promise<void> {
	render(<AdDemo />);
	fireEvent.click(
		await screen.findByRole("button", { name: AD_DEMO_TEXT.start }),
	);
}

describe("AdDemo auction run", () => {
	beforeEach(() => {
		requestAndDisplay.mockReset();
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
				screen.getByRole("button", { name: AD_DEMO_TEXT.start }),
			).toBeEnabled(),
		);
		expect(requestAndDisplay).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("alert")).toBeNull();
		expect(reportError).not.toHaveBeenCalled();
	});
});
