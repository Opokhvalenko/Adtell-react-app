import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors-lazy";
import {
	markAdsBooted,
	resetAdsBootForTests,
	useAuctionForSlots,
} from "./boot";

vi.mock("@/reporting/errors-lazy", () => ({ reportError: vi.fn() }));

function stubModule(initAds: () => Promise<void> | void) {
	Object.assign(window, { __ads: { initAds } });
}

describe("useAuctionForSlots", () => {
	afterEach(() => {
		resetAdsBootForTests();
		vi.mocked(reportError).mockClear();
		Reflect.deleteProperty(window, "__ads");
	});

	it("before the ad module boots it does nothing, so the first paint is not slowed", () => {
		const initAds = vi.fn();
		stubModule(initAds);

		renderHook(() => useAuctionForSlots("ad-top-adtelligent"));

		expect(initAds).not.toHaveBeenCalled();
	});

	it("after boot it asks for an auction once per new set of slots, not on every render", () => {
		const initAds = vi.fn();
		stubModule(initAds);
		markAdsBooted();

		const { rerender } = renderHook(({ key }) => useAuctionForSlots(key), {
			initialProps: { key: "ad-top-adtelligent" },
		});
		rerender({ key: "ad-top-adtelligent" });
		expect(initAds).toHaveBeenCalledTimes(1);

		// A sidebar appeared after a resize
		rerender({ key: "ad-top-adtelligent ad-right-bidmatic" });
		expect(initAds).toHaveBeenCalledTimes(2);
	});

	it("a page without slots (sign-in) asks for nothing", () => {
		const initAds = vi.fn();
		stubModule(initAds);
		markAdsBooted();

		renderHook(() => useAuctionForSlots(""));

		expect(initAds).not.toHaveBeenCalled();
	});

	it("a failed auction start is reported, not thrown into React", async () => {
		const failure = new Error("blocked");
		stubModule(() => Promise.reject(failure));
		markAdsBooted();

		renderHook(() => useAuctionForSlots("ad-top-adtelligent"));

		await vi.waitFor(() =>
			expect(reportError).toHaveBeenCalledWith(
				failure,
				expect.objectContaining({ where: "useAuctionForSlots" }),
			),
		);
	});
});
