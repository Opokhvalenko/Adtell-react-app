import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import {
	markAdsBooted,
	resetAdsBootForTests,
	useAuctionForSlots,
} from "./boot";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

/** The hook reads the page from the router, as it does inside the app. */
function Router({ children }: { children: ReactNode }) {
	return <MemoryRouter initialEntries={["/"]}>{children}</MemoryRouter>;
}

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

		renderHook(() => useAuctionForSlots("ad-top-adtelligent"), {
			wrapper: Router,
		});

		expect(initAds).not.toHaveBeenCalled();
	});

	it("after boot it asks for an auction once per new set of slots, not on every render", () => {
		const initAds = vi.fn();
		stubModule(initAds);
		markAdsBooted();

		const { rerender } = renderHook(({ key }) => useAuctionForSlots(key), {
			initialProps: { key: "ad-top-adtelligent" },
			wrapper: Router,
		});
		rerender({ key: "ad-top-adtelligent" });
		expect(initAds).toHaveBeenCalledTimes(1);

		// A sidebar appeared after a resize
		rerender({ key: "ad-top-adtelligent ad-right-bidmatic" });
		expect(initAds).toHaveBeenCalledTimes(2);
	});

	it("a new page with the same slots asks again: a bar from the last page gets another chance (AFE-R90)", () => {
		const initAds = vi.fn();
		stubModule(initAds);
		markAdsBooted();

		// At 1280 px and up the feed and a story have the same slots
		const { result } = renderHook(
			() => {
				useAuctionForSlots("ad-top-adtelligent ad-right-bidmatic");
				return useNavigate();
			},
			{ wrapper: Router },
		);
		expect(initAds).toHaveBeenCalledTimes(1);

		act(() => {
			void result.current("/news/1");
		});
		expect(initAds).toHaveBeenCalledTimes(2);

		// A query string is the same page
		act(() => {
			void result.current("/news/1?ref=feed");
		});
		expect(initAds).toHaveBeenCalledTimes(2);
	});

	it("a page without slots (sign-in) asks for nothing", () => {
		const initAds = vi.fn();
		stubModule(initAds);
		markAdsBooted();

		renderHook(() => useAuctionForSlots(""), { wrapper: Router });

		expect(initAds).not.toHaveBeenCalled();
	});

	it("a failed auction start is reported, not thrown into React", async () => {
		const failure = new Error("blocked");
		stubModule(() => Promise.reject(failure));
		markAdsBooted();

		renderHook(() => useAuctionForSlots("ad-top-adtelligent"), {
			wrapper: Router,
		});

		await vi.waitFor(() =>
			expect(reportError).toHaveBeenCalledWith(
				failure,
				expect.objectContaining({ where: "useAuctionForSlots" }),
			),
		);
	});
});
