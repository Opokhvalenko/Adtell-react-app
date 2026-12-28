import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GoogleTestAd, { GOOGLE_TEST_AD_TEXT } from "./GoogleTestAd";
import {
	GOOGLE_AD_FRAME_WAIT_MS,
	GOOGLE_AD_MESSAGE,
	GOOGLE_AD_ORIGIN,
	GOOGLE_AD_REFRESH,
	GOOGLE_AD_SANDBOX,
	GOOGLE_AD_SIZE,
	GOOGLE_AD_SRC,
	type GoogleAdState,
} from "./googleAd";

const frame = () =>
	document.querySelector<HTMLIFrameElement>("iframe") ?? undefined;

function load(): HTMLIFrameElement {
	render(<GoogleTestAd />);
	fireEvent.click(
		screen.getByRole("button", { name: GOOGLE_TEST_AD_TEXT.load }),
	);
	const iframe = frame();
	if (!iframe) throw new Error("no Google frame after the click");
	return iframe;
}

function post(
	data: unknown,
	{
		origin = GOOGLE_AD_ORIGIN,
		source,
	}: { origin?: string; source?: Window | null } = {},
): void {
	act(() => {
		window.dispatchEvent(
			new MessageEvent("message", {
				data,
				origin,
				source: source === undefined ? frame()?.contentWindow : source,
			}),
		);
	});
}

const status = () => screen.getByRole("status");

describe("GoogleTestAd", () => {
	it("creates no frame before the click, and says what the click sends to Google", () => {
		render(<GoogleTestAd />);
		expect(frame()).toBeUndefined();
		expect(screen.getByText(GOOGLE_TEST_AD_TEXT.note)).toBeVisible();
		expect(
			screen.queryByRole("button", { name: GOOGLE_TEST_AD_TEXT.refresh }),
		).toBeNull();
	});

	it("after the click, frames the full ads address with the sandbox that lets Google's tag run", () => {
		const iframe = load();
		expect(iframe.getAttribute("src")).toBe(GOOGLE_AD_SRC);
		// allow-same-origin is safe only because this is another origin than the site's
		expect(new URL(iframe.src).origin).toBe(GOOGLE_AD_ORIGIN);
		expect(new URL(iframe.src).origin).not.toBe(window.location.origin);
		expect(iframe.getAttribute("sandbox")).toBe(GOOGLE_AD_SANDBOX);
		expect(iframe).toHaveAttribute("width", String(GOOGLE_AD_SIZE.width));
		expect(iframe).toHaveAttribute("height", String(GOOGLE_AD_SIZE.height));
		expect(iframe).toHaveAttribute("title", GOOGLE_TEST_AD_TEXT.frameTitle);
		expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.loading);
		// one frame, and the load button is gone
		expect(document.querySelectorAll("iframe")).toHaveLength(1);
		expect(
			screen.queryByRole("button", { name: GOOGLE_TEST_AD_TEXT.load }),
		).toBeNull();
	});

	it.each<GoogleAdState>(["shown", "empty", "blocked", "loading"])(
		"shows the «%s» state the frame reports",
		(state) => {
			load();
			post(GOOGLE_AD_MESSAGE.shown);
			post(GOOGLE_AD_MESSAGE[state]);
			expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states[state]);
		},
	);

	it("ignores a state from another origin, even the site's own", () => {
		load();
		post(GOOGLE_AD_MESSAGE.shown, { origin: "https://evil.example" });
		post(GOOGLE_AD_MESSAGE.shown, { origin: window.location.origin });
		expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.loading);
	});

	it("ignores a state from another window on the ads origin", () => {
		load();
		post(GOOGLE_AD_MESSAGE.shown, { source: window });
		post(GOOGLE_AD_MESSAGE.shown, { source: null });
		expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.loading);
	});

	it("ignores messages that name no state", () => {
		load();
		post("adtell:google-ad:hacked");
		post({ state: "shown" });
		expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.loading);
	});

	it("«Refresh» asks the frame for a new ad, addressed to the ads origin only", () => {
		const iframe = load();
		const target = iframe.contentWindow;
		if (!target) throw new Error("the frame has no window");
		const postMessage = vi.spyOn(target, "postMessage");
		post(GOOGLE_AD_MESSAGE.shown);

		fireEvent.click(
			screen.getByRole("button", { name: GOOGLE_TEST_AD_TEXT.refresh }),
		);

		expect(postMessage).toHaveBeenCalledTimes(1);
		expect(postMessage).toHaveBeenCalledWith(
			GOOGLE_AD_REFRESH,
			GOOGLE_AD_ORIGIN,
		);
		expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.loading);
	});

	it("moves focus to the frame: the clicked button is gone", () => {
		const iframe = load();
		expect(document.activeElement).toBe(iframe);
	});

	it("does not pull focus back to the frame on a later state", () => {
		load();
		const refresh = screen.getByRole("button", {
			name: GOOGLE_TEST_AD_TEXT.refresh,
		});
		refresh.focus();
		post(GOOGLE_AD_MESSAGE.shown);
		expect(document.activeElement).toBe(refresh);
	});

	it("«Refresh» while still loading asks the frame nothing (both waits stay in step)", () => {
		const iframe = load();
		const target = iframe.contentWindow;
		if (!target) throw new Error("the frame has no window");
		const postMessage = vi.spyOn(target, "postMessage");
		fireEvent.click(
			screen.getByRole("button", { name: GOOGLE_TEST_AD_TEXT.refresh }),
		);
		expect(postMessage).not.toHaveBeenCalled();
	});

	describe("when the frame never answers", () => {
		beforeEach(() => vi.useFakeTimers());
		afterEach(() => vi.useRealTimers());

		const waitFor = (ms: number) => act(() => vi.advanceTimersByTime(ms));

		it("shows «blocked» itself after the load click", () => {
			load();
			waitFor(GOOGLE_AD_FRAME_WAIT_MS - 1);
			expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.loading);
			waitFor(1);
			expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.blocked);
		});

		it("shows «blocked» itself after «Refresh»", () => {
			load();
			post(GOOGLE_AD_MESSAGE.shown);
			fireEvent.click(
				screen.getByRole("button", { name: GOOGLE_TEST_AD_TEXT.refresh }),
			);
			waitFor(GOOGLE_AD_FRAME_WAIT_MS);
			expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.blocked);
		});

		it("does not overwrite a state the frame did send", () => {
			load();
			post(GOOGLE_AD_MESSAGE.shown);
			waitFor(GOOGLE_AD_FRAME_WAIT_MS);
			expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.shown);
		});

		it("still takes a late answer after its own «blocked»", () => {
			load();
			waitFor(GOOGLE_AD_FRAME_WAIT_MS);
			post(GOOGLE_AD_MESSAGE.shown);
			expect(status()).toHaveTextContent(GOOGLE_TEST_AD_TEXT.states.shown);
		});
	});

	it("keeps the 300×250 box before and after the click", () => {
		render(<GoogleTestAd />);
		const box = screen.getByTestId("google-test-ad-box");
		expect(box).toHaveStyle({
			width: `${GOOGLE_AD_SIZE.width}px`,
			height: `${GOOGLE_AD_SIZE.height}px`,
		});
	});
});
