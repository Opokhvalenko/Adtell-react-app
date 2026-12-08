import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdSlot, { AD_SLOT_TEXT } from "./AdSlot";

/** Prebid finds slots by fixed ids, so the tests use one too. */
const SLOT_ID = "ad-top-adtelligent";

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

describe("AdSlot", () => {
	it("shows a neutral loading box at the first size", () => {
		render(<AdSlot id={SLOT_ID} sizes={["320x50"]} />);
		expect(
			screen.getByText(`${AD_SLOT_TEXT.loading} · 320×50`),
		).toBeInTheDocument();
	});

	it("falls back to an honest empty slot, never a made-up brand", async () => {
		render(<AdSlot id={SLOT_ID} sizes={["728x90"]} fallbackMs={50} />);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(60);
		});

		expect(screen.getByText(AD_SLOT_TEXT.empty)).toBeInTheDocument();
		expect(screen.getByText("728×90")).toBeInTheDocument();
		expect(document.body.textContent).not.toMatch(
			/Adtelligent Smart|AI-Powered/,
		);
	});

	it("keeps a slot id as text, not markup, in the fallback", async () => {
		render(
			<AdSlot
				id={'x"><img src=x onerror=alert(1)>'}
				sizes={["300x250"]}
				fallbackMs={10}
			/>,
		);
		await act(async () => {
			await vi.advanceTimersByTimeAsync(20);
		});
		expect(document.querySelector("img")).toBeNull();
	});
});
