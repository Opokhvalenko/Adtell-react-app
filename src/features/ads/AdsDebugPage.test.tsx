import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdsDebugPage, { RUN_FAILED_TEXT } from "./AdsDebugPage";

const refreshAds = vi.hoisted(() => vi.fn<() => Promise<void>>());

vi.mock("virtual:ads-module", async () => ({
	...(await vi.importActual<object>("@/test/mocks/virtual-ads-module")),
	refreshAds,
}));

// The preview slots are not under test (they need the ad module and IntersectionObserver)
vi.mock("./DemoSlots", () => ({ default: () => null }));

describe("AdsDebugPage", () => {
	it("a failed Refresh is shown in the page, and a working one clears it", async () => {
		render(<AdsDebugPage />);

		refreshAds.mockRejectedValueOnce(new Error("Prebid queue did not run"));
		fireEvent.click(screen.getByRole("button", { name: "Refresh bids" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(RUN_FAILED_TEXT);

		refreshAds.mockResolvedValueOnce();
		fireEvent.click(
			await screen.findByRole("button", { name: "Refresh bids" }),
		);
		await waitFor(() =>
			expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
		);
	});
});
