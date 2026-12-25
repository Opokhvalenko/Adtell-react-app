import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import { REQUEST_TIMEOUT_MS } from "../../../modules/ownAdServer.js";
import {
	BIDDER_TIMEOUT,
	EMPTY_SLOT_TEXT,
	finishWithoutWinner,
	LATE_PASS_MS,
	EMPTY_SLOT_HEIGHT_PX as MODULE_EMPTY_HEIGHT,
	TOP_SLOT_ID as MODULE_TOP_SLOT_ID,
	renderEmptySlot,
	SIDE_SIZES,
	setSlotSize,
	topBannerSizes,
} from "../../../modules/prebid.auction.js";
import AdSlot, {
	AD_SLOT_TEXT,
	AUCTION_NO_WINNER_END_MS,
	DEFAULT_FALLBACK_MS,
	EMPTY_SLOT_HEIGHT_PX,
} from "./AdSlot";
import { RECTANGLE_SIZES, TOP_SLOT_ID } from "./placements";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const SIDEBAR_ID = "ad-right-bidmatic";

/** Prebid finds slots by fixed ids, so the tests use one too. */
const SLOT_ID = "ad-top-adtelligent";

/** The «No ad right now» bar inside a slot, whichever side drew it. */
const barOf = (id: string) =>
	document
		.getElementById(id)
		?.querySelector<HTMLElement>("[data-ad-fallback]") ?? null;

/** Reports every observed element as visible right away. */
class VisibleObserver {
	constructor(private readonly callback: IntersectionObserverCallback) {}
	observe(target: Element) {
		this.callback(
			[{ isIntersecting: true, target } as IntersectionObserverEntry],
			this as unknown as IntersectionObserver,
		);
	}
	disconnect() {}
	unobserve() {}
	takeRecords() {
		return [];
	}
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.stubGlobal("IntersectionObserver", VisibleObserver);
	window.__ads = { registry: {} };
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	window.__ads = undefined;
});

describe("AdSlot leaving the page", () => {
	afterEach(() => vi.mocked(reportError).mockClear());

	it.each([
		[
			"throws",
			() => {
				throw new Error("gpt gone");
			},
		],
		["rejects", () => Promise.reject(new Error("gpt gone"))],
	])(
		"an unmount that %s is reported, not swallowed",
		async (_case, unmount) => {
			window.__ads = { registry: {}, unmount };
			const { unmount: leave } = render(
				<AdSlot id={SLOT_ID} sizes={["300x250"]} />,
			);
			leave();
			await act(async () => {
				await vi.advanceTimersByTimeAsync(0);
			});

			expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
				where: "AdSlot:unmount",
				domId: SLOT_ID,
			});
		},
	);
});

/** The empty bar the old 3 s timer drew over an ad still on its way on Slow 4G (AFE-R76). */
const OLD_FALLBACK_MS = 3000;

describe("AdSlot fallback timing (AFE-R76)", () => {
	it("knows when the module ends an auction without a winner", () => {
		expect(AUCTION_NO_WINNER_END_MS).toBe(
			Math.max(BIDDER_TIMEOUT, REQUEST_TIMEOUT_MS) + LATE_PASS_MS,
		);
	});

	it("leaves a slow boot room for a whole auction before drawing the bar", () => {
		expect(DEFAULT_FALLBACK_MS).toBeGreaterThan(
			OLD_FALLBACK_MS + AUCTION_NO_WINNER_END_MS,
		);
	});

	it("draws no bar at the old 3 s mark, and the bar once its own time has passed", async () => {
		render(<AdSlot id={SLOT_ID} sizes={["728x90"]} />);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(OLD_FALLBACK_MS + 1);
		});
		expect(screen.queryByText(AD_SLOT_TEXT.empty)).toBeNull();

		await act(async () => {
			await vi.advanceTimersByTimeAsync(DEFAULT_FALLBACK_MS - OLD_FALLBACK_MS);
		});
		expect(screen.getByText(AD_SLOT_TEXT.empty)).toBeInTheDocument();
	});
});

describe("AdSlot", () => {
	// AFE-R86: below ad-fit the banner spans the screen; the 300×250 keeps its frame
	it("only the banner drops its side frame and corners on a narrow phone", () => {
		const { unmount } = render(
			<AdSlot id={SLOT_ID} sizes={["320x50"]} type="banner" />,
		);
		const banner = document.getElementById(SLOT_ID);
		expect(banner).toHaveClass(
			"max-ad-fit:border-x-0",
			"max-ad-fit:rounded-none",
		);
		unmount();
		render(<AdSlot id={SIDEBAR_ID} sizes={RECTANGLE_SIZES} type="inline" />);
		const rectangle = document.getElementById(SIDEBAR_ID);
		expect(rectangle?.className).not.toMatch(/max-ad-fit:/);
	});

	it("shows a plain empty box at the first size while the auction runs", () => {
		render(<AdSlot id={SLOT_ID} sizes={["320x50"]} />);
		const slot = document.getElementById(SLOT_ID);
		expect(slot?.style.width).toBe("320px");
		expect(slot?.style.height).toBe("50px");
		// No tech words in the placeholder
		expect(slot?.textContent).toBe("");
	});

	it("falls back to an honest empty slot, never a made-up brand", async () => {
		render(<AdSlot id={SIDEBAR_ID} sizes={RECTANGLE_SIZES} fallbackMs={50} />);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(60);
		});

		expect(screen.getByText(AD_SLOT_TEXT.empty)).toBeInTheDocument();
		// An empty inline slot shrinks to a slim bar instead of a 250 px grey box
		const slot = document.getElementById(SIDEBAR_ID);
		expect(slot?.style.height).toBe(`${EMPTY_SLOT_HEIGHT_PX}px`);
		// The bar's 36 px include its frame
		expect(slot?.style.boxSizing).toBe("border-box");
	});

	it("an empty top banner keeps its reserved size, so the page under it never moves", async () => {
		render(
			<AdSlot id={SLOT_ID} sizes={["320x50"]} type="banner" fallbackMs={50} />,
		);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(60);
		});

		const slot = document.getElementById(SLOT_ID);
		expect(slot?.textContent).toBe(AD_SLOT_TEXT.empty);
		expect(slot?.style.height).toBe("50px");
		expect(slot?.style.minHeight).toBe("50px");
		// The bar leaves the slot's own size alone: the 1px frame stays outside the 50 px (52 px in all)
		expect(slot?.style.boxSizing).not.toBe("border-box");
		expect(slot).toHaveClass("box-content");
	});

	it("keeps a creative the module put in the slot", async () => {
		render(<AdSlot id={SLOT_ID} sizes={["300x250"]} fallbackMs={50} />);
		const slot = document.getElementById(SLOT_ID);
		const placeholder = document.createElement("div");
		placeholder.className = "ads-placeholder";
		const creative = document.createElement("div");
		creative.textContent = "Creative";
		slot?.append(placeholder, creative);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(60);
		});
		expect(screen.getByText("Creative")).toBeInTheDocument();
		expect(screen.queryByText(AD_SLOT_TEXT.empty)).toBeNull();
	});

	it("treats the module's empty placeholder alone as no ad", async () => {
		render(<AdSlot id={SLOT_ID} sizes={["300x250"]} fallbackMs={50} />);
		const placeholder = document.createElement("div");
		placeholder.className = "ads-placeholder";
		document.getElementById(SLOT_ID)?.append(placeholder);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(60);
		});
		expect(screen.getByText(AD_SLOT_TEXT.empty)).toBeInTheDocument();
	});

	it("the ad modules ship their CSS as build stylesheets, never as a runtime <style>", () => {
		// The page CSP has no 'unsafe-inline' for styles: an injected <style> would be blocked
		const modules = resolve(__dirname, "../../../modules");
		for (const [file, sheets] of [
			["prebid.auction.js", ["ads.css", "prebid.ads.css"]],
			["google.only.js", ["ads.css"]],
		] as const) {
			const code = readFileSync(resolve(modules, file), "utf8");
			expect(code, file).not.toMatch(/createElement\(\s*["']style["']/);
			for (const sheet of sheets) {
				expect(code, file).toContain(`import "/modules/${sheet}";`);
			}
		}
	});

	it("the module's slot CSS leaves colours and corners to the page tokens", () => {
		// Unlayered module CSS beats Tailwind utilities, so it must not set any of these
		for (const file of ["ads.css", "prebid.ads.css"]) {
			const css = readFileSync(
				resolve(__dirname, "../../../modules", file),
				"utf8",
			);
			const slotRules = css.match(/\.ads-slot\s*\{[^}]*\}/g) ?? [];
			expect(slotRules.length, file).toBeGreaterThan(0);
			for (const rule of slotRules) {
				expect(rule, file).not.toMatch(/background|border|border-radius/);
			}
		}
	});

	it("every slot left without a winner ends as the empty bar, not a blank box", () => {
		const ids = ["ad-left-adtelligent", "ad-right-bidmatic"];
		for (const id of ids) {
			const slot = document.createElement("div");
			slot.id = id;
			slot.innerHTML = '<div class="ads-placeholder"></div>';
			document.body.append(slot);
		}
		Object.assign(window, {
			// The only Adtelligent bid is already on the page, so it must not fill these slots too
			__ads: { rendered: {}, renderedByAdId: new Set(["shown"]) },
			pbjs: {
				getBidResponsesForAdUnitCode: () => ({
					bids: [{ bidderCode: "adtelligent", adId: "shown" }],
				}),
			},
		});
		try {
			finishWithoutWinner(ids);
			for (const id of ids) {
				expect(document.getElementById(id)?.textContent).toBe(EMPTY_SLOT_TEXT);
			}
		} finally {
			for (const id of ids) document.getElementById(id)?.remove();
			Object.assign(window, { pbjs: undefined });
		}
	});

	it("the module and the slot say the same thing about an empty slot", () => {
		expect(EMPTY_SLOT_TEXT).toBe(AD_SLOT_TEXT.empty);
		expect(MODULE_EMPTY_HEIGHT).toBe(EMPTY_SLOT_HEIGHT_PX);
	});

	it("both bars carry the page they were drawn on, so the module keeps them there (AFE-R79)", async () => {
		history.pushState({}, "", "/news/x");
		try {
			render(<AdSlot id={SLOT_ID} sizes={["728x90"]} fallbackMs={50} />);
			await act(async () => {
				await vi.advanceTimersByTimeAsync(60);
			});
			expect(barOf(SLOT_ID)?.dataset.adFallback).toBe("/news/x");

			Object.assign(window, { __ads: { rendered: {} } });
			renderEmptySlot(SLOT_ID);
			expect(barOf(SLOT_ID)?.dataset.adFallback).toBe("/news/x");
		} finally {
			history.replaceState({}, "", "/");
		}
	});

	it("the module draws the top slot's bar at the reserved banner size, no stripes", () => {
		const [[w, h]] = topBannerSizes(window.innerWidth);
		render(<AdSlot id={SLOT_ID} sizes={[`${w}x${h}`]} type="banner" />);
		const slot = document.getElementById(SLOT_ID);
		// A winner of another size was sized into the slot before its frame failed
		if (slot) setSlotSize(slot, [300, 250]);
		// afterEach clears the module's state object; the module itself creates it on load
		Object.assign(window, { __ads: { rendered: {} } });
		renderEmptySlot(SLOT_ID);
		expect(slot?.textContent).toBe(AD_SLOT_TEXT.empty);
		expect(slot?.style.width).toBe(`${w}px`);
		expect(slot?.style.height).toBe(`${h}px`);
		expect(slot?.style.minHeight).toBe(`${h}px`);
		expect(slot?.style.boxSizing).toBe("content-box");
		expect(slot?.querySelector("img, svg")).toBeNull();
	});

	it("the module and the page name the same top slot", () => {
		expect(MODULE_TOP_SLOT_ID).toBe(TOP_SLOT_ID);
	});

	it("the sidebar reserves the size the auction asks for, not a 600 px box", () => {
		expect(SIDE_SIZES.map(([w, h]: number[]) => `${w}x${h}`)).toEqual(
			RECTANGLE_SIZES,
		);
		render(<AdSlot id={SIDEBAR_ID} sizes={RECTANGLE_SIZES} />);
		expect(document.getElementById(SIDEBAR_ID)?.style.height).toBe("250px");
	});

	it("the frame sits outside the reserved size, so a creative is never cropped", () => {
		render(<AdSlot id={SIDEBAR_ID} sizes={RECTANGLE_SIZES} />);
		const slot = document.getElementById(SIDEBAR_ID);
		expect(slot).toHaveClass("box-content");
		// A creative after the empty bar gets content-box back from the module
		if (slot) {
			slot.style.boxSizing = "border-box";
			setSlotSize(slot, [300, 250]);
		}
		expect(slot?.style.boxSizing).toBe("content-box");
		expect(slot?.style.height).toBe("250px");
	});

	it("a sidebar without a bid becomes the slim bar", () => {
		render(<AdSlot id={SIDEBAR_ID} sizes={RECTANGLE_SIZES} />);
		Object.assign(window, { __ads: { rendered: {} } });
		renderEmptySlot(SIDEBAR_ID);
		const slot = document.getElementById(SIDEBAR_ID);
		expect(slot?.textContent).toBe(AD_SLOT_TEXT.empty);
		expect(slot?.style.height).toBe(`${EMPTY_SLOT_HEIGHT_PX}px`);
		// The bar's 36 px include its frame
		expect(slot?.style.boxSizing).toBe("border-box");
	});

	it("labels the slot as an ad and names no bidder", () => {
		render(<AdSlot id={SLOT_ID} sizes={["320x50"]} />);
		const badge = screen.getByText(AD_SLOT_TEXT.label);
		expect(badge).toBeVisible();
		expect(badge.textContent).toBe(AD_SLOT_TEXT.label);
	});
});
