import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/lib/query";
import { useAuth } from "@/store/auth";
import { playAdFrames, stubSyncAdFrameChannel } from "@/test/adFrame";
import { createFakeServer, jsonResponse as json } from "@/test/fakeServer";
import { AD_SANDBOX } from "../../../../modules/adFrame.js";
import { MY_ADS_URL } from "../api";
import { MY_ADS_TEXT } from "../myAdsText";
import { HtmlAdThumb } from "./HtmlAdThumb";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const AD_ID = "65a1b2c3d4e5f60718293a01";
const PREVIEW_URL = `${MY_ADS_URL}/${AD_ID}/preview`;
const PREVIEW_KEY = ["user", "u1", "adPreview", AD_ID];
const REFRESH_URL = "/api/auth/refresh";
const MARKUP = `<b id="own-ad">Winter sale</b><script>window.ranHere = true</script>`;
const ANSWER = { html: MARKUP, w: 300, h: 250 };
const HTTP_OK = 200;

/** Observers on the page; `scrollNear` reports their elements as close to the screen. */
let observers: Array<{ margin?: string; near: () => void }> = [];
class ManualObserver {
	private target: Element | null = null;
	constructor(
		callback: IntersectionObserverCallback,
		init?: { rootMargin?: string },
	) {
		observers.push({
			margin: init?.rootMargin,
			near: () => {
				if (!this.target) return;
				callback(
					[
						{
							isIntersecting: true,
							target: this.target,
						} as unknown as IntersectionObserverEntry,
					],
					this as unknown as IntersectionObserver,
				);
			},
		});
	}
	observe(target: Element) {
		this.target = target;
	}
	disconnect() {
		this.target = null;
	}
}
const scrollNear = () =>
	act(async () => {
		for (const { near } of observers) near();
	});

const server = createFakeServer();
const bidWon = vi.fn();
/** Not in `<head>`: the ad module, which the test helper loads, keeps a hidden frame there. */
const frames = () => document.body.querySelectorAll("iframe");
const word = () => screen.queryByText(MY_ADS_TEXT.previewHtml);

function renderThumb() {
	return render(<HtmlAdThumb adId={AD_ID} />, {
		wrapper: ({ children }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
	});
}

/** Failed for good after one request: a query that will retry is still `pending`. */
async function expectGivenUp() {
	await waitFor(() =>
		expect(queryClient.getQueryState(PREVIEW_KEY)?.status).toBe("error"),
	);
	expect(server.sent("GET", PREVIEW_URL)).toHaveLength(1);
	expect(word()).toBeInTheDocument();
	expect(frames()).toHaveLength(0);
}

async function renderDrawn() {
	const view = renderThumb();
	await scrollNear();
	await server.answer("GET", PREVIEW_URL, json(HTTP_OK, ANSWER));
	await waitFor(() => expect(frames()).toHaveLength(1));
	return view;
}

beforeEach(() => {
	observers = [];
	server.reset();
	bidWon.mockClear();
	queryClient.clear();
	useAuth.setState({ userId: "u1" });
	vi.stubGlobal("fetch", server.fetch);
	vi.stubGlobal("IntersectionObserver", ManualObserver);
	stubSyncAdFrameChannel();
	Object.assign(window, { __analytics: { bidWon } });
});

afterEach(() => {
	vi.unstubAllGlobals();
	Reflect.deleteProperty(window, "__analytics");
	useAuth.setState({ userId: null });
});

describe("HtmlAdThumb", () => {
	it("asks for the ad only when its row is near the screen, and once", async () => {
		renderThumb();
		await act(async () => {});
		expect(server.fetch).not.toHaveBeenCalled();
		expect(word()).toBeInTheDocument();
		expect(observers.at(-1)?.margin).toBe("200px 0px");

		await scrollNear();
		await server.expectSentOnce("GET", PREVIEW_URL);
	});

	it("draws the markup only inside the sandboxed frame, which nobody can enter", async () => {
		await renderDrawn();
		const [frame] = frames();
		expect(frame.getAttribute("sandbox")).toBe(AD_SANDBOX);
		expect(AD_SANDBOX).not.toContain("allow-same-origin");
		expect(frame.closest("[inert]")).not.toBeNull();
		// Until the frame has drawn it, the word stays
		expect(word()).toBeInTheDocument();

		let received: string[] = [];
		act(() => {
			received = playAdFrames().received;
		});
		expect(received).toHaveLength(1);
		expect(received[0]).toContain(MARKUP);
		expect(word()).toBeNull();
		expect(document.getElementById("own-ad")).toBeNull();
		expect(window).not.toHaveProperty("ranHere");
	});

	it("looking is not showing: no win is reported and only the preview is asked for", async () => {
		await renderDrawn();
		act(() => {
			playAdFrames();
		});
		expect(bidWon).not.toHaveBeenCalled();
		expect(server.fetch).toHaveBeenCalledTimes(1);
	});

	it.each([404, 429])(
		"a %i leaves the word «HTML» and is not asked again",
		async (status) => {
			renderThumb();
			await scrollNear();
			await server.answer("GET", PREVIEW_URL, json(status, { html: MARKUP }));
			await expectGivenUp();
		},
	);

	it("an ended session (401) leaves the word «HTML»", async () => {
		renderThumb();
		await scrollNear();
		await server.answer("GET", PREVIEW_URL, json(401, {}));
		await server.answer("POST", REFRESH_URL, json(401, {}));
		await expectGivenUp();
	});

	it.each([
		["no markup", { w: 300, h: 250 }],
		["blank markup", { ...ANSWER, html: " " }],
		["markup that is not text", { ...ANSWER, html: { a: 1 } }],
		["a zero side", { ...ANSWER, w: 0 }],
		["a side as text", { ...ANSWER, h: "250" }],
		["no object", null],
	])("an answer with %s leaves the word «HTML»", async (_case, body) => {
		renderThumb();
		await scrollNear();
		await server.answer("GET", PREVIEW_URL, json(HTTP_OK, body));
		await expectGivenUp();
	});

	it("a frame that never answers is taken away and the word stays", async () => {
		await renderDrawn();
		vi.useFakeTimers();
		try {
			// Drawn again under fake timers: the frame's own timer must be one of them
			queryClient.setQueryData(PREVIEW_KEY, {
				...ANSWER,
				w: 320,
			});
			await act(() => vi.advanceTimersByTimeAsync(0));
			expect(frames()).toHaveLength(1);
			act(() => {
				playAdFrames("silent");
			});
			await act(() => vi.runAllTimersAsync());
			expect(frames()).toHaveLength(0);
			expect(word()).toBeInTheDocument();
		} finally {
			vi.useRealTimers();
		}
	});

	it("coming back to the page draws the ad without asking again", async () => {
		const { unmount } = await renderDrawn();
		unmount();
		expect(frames()).toHaveLength(0);

		renderThumb();
		await scrollNear();
		await waitFor(() => expect(frames()).toHaveLength(1));
		expect(server.sent("GET", PREVIEW_URL)).toHaveLength(1);
	});

	it("another account does not see the ad: it goes with the account that owns it", async () => {
		await renderDrawn();
		act(() => {
			playAdFrames();
		});
		expect(word()).toBeNull();

		act(() => useAuth.setState({ userId: "u2" }));
		expect(frames()).toHaveLength(0);
		expect(word()).toBeInTheDocument();
		await waitFor(() =>
			expect(server.sent("GET", PREVIEW_URL)).toHaveLength(2),
		);
	});

	it("in StrictMode one frame is left", async () => {
		render(
			<StrictMode>
				<QueryClientProvider client={queryClient}>
					<HtmlAdThumb adId={AD_ID} />
				</QueryClientProvider>
			</StrictMode>,
		);
		await scrollNear();
		await server.answer("GET", PREVIEW_URL, json(HTTP_OK, ANSWER));
		await waitFor(() => expect(frames()).toHaveLength(1));
		act(() => {
			playAdFrames();
		});
		expect(word()).toBeNull();
	});
});
