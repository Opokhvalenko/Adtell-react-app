import { act, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { playAdFrames, stubSyncAdFrameChannel } from "@/test/adFrame";
import { AD_FRAME_SRC } from "../../../modules/adFrame.js";
import { AD_SLOT_TEXT } from "./AdSlot";
import HouseAd, { HouseAdSlot } from "./HouseAd";
import {
	AD_SLOT_IDS,
	HOUSE_BOTTOM_SLOT_ID,
	HOUSE_SLOT_IDS,
	HOUSE_TOP_SLOT_ID,
	houseBannerSizesFor,
} from "./placements";

const CREATIVE = "<p>House ad</p>";

function bidAnswer(): Response {
	return new Response(
		JSON.stringify({
			adm: CREATIVE,
			w: 728,
			h: 90,
			cpm: 2,
			lineItemId: "li-1",
		}),
		{ status: 200, headers: { "Content-Type": "application/json" } },
	);
}

const fetchMock = vi.fn(
	async (_input: RequestInfo | URL, _init?: RequestInit) => bidAnswer(),
);
const bidWon = vi.fn();

/** Lets pending promises and the module's chunk load finish, so a «nothing happened» check is real. */
const SETTLE_MS = 50;
const settle = () =>
	act(() => new Promise<void>((resolve) => setTimeout(resolve, SETTLE_MS)));

const frameIn = (id: string) =>
	document
		.getElementById(id)
		?.querySelector<HTMLIFrameElement>(`iframe[src="${AD_FRAME_SRC}"]`) ?? null;

beforeEach(() => {
	fetchMock.mockClear();
	fetchMock.mockImplementation(async () => bidAnswer());
	bidWon.mockClear();
	vi.stubGlobal("fetch", fetchMock);
	stubSyncAdFrameChannel();
	Object.assign(window, { __analytics: { bidWon }, __adslog: [] });
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	Reflect.deleteProperty(window, "__analytics");
});

describe("house slot ids", () => {
	it("differ from every auction id, so the Prebid module never sees them", () => {
		for (const id of HOUSE_SLOT_IDS) {
			expect(AD_SLOT_IDS).not.toContain(id);
			expect(id).not.toBe("ad-right-beautiful");
		}
	});
});

describe("houseBannerSizesFor", () => {
	it.each([
		[320, "320x50"],
		[761, "320x50"],
		[762, "728x90"],
		[1440, "728x90"],
		[2560, "728x90"],
	])("at %i px asks for %s, never the 970 leaderboard", (width, size) => {
		expect(houseBannerSizesFor(width)).toEqual([size]);
	});
});

describe("HouseAdSlot", () => {
	it("asks our own ad server as a guest, for its own size", async () => {
		render(<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />);

		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		const [url, init] = fetchMock.mock.calls[0];
		expect(String(url)).toBe("/api/bid?size=728x90&type=banner");
		// A signed-in viewer must not get demo visitors' creatives next to a form
		expect(init?.credentials).toBe("omit");
	});

	it("draws the answer in the sandboxed ad frame and reports one win", async () => {
		render(<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />);

		await waitFor(() => expect(frameIn(HOUSE_TOP_SLOT_ID)).not.toBeNull());
		const { received } = playAdFrames();
		expect(received).toHaveLength(1);
		expect(received[0]).toContain(CREATIVE);
		await waitFor(() => expect(bidWon).toHaveBeenCalledTimes(1));
		expect(bidWon.mock.calls[0][0]).toMatchObject({
			adUnitCode: HOUSE_TOP_SLOT_ID,
			bidder: "adtell",
			adapter: "adtell",
			cpm: 2,
			creativeId: "li-1",
		});
		expect(screen.queryByText(AD_SLOT_TEXT.empty)).toBeNull();
	});

	it.each([
		["no line item (204)", async () => new Response(null, { status: 204 })],
		[
			"too many requests (429)",
			async () => new Response(null, { status: 429 }),
		],
		["a server error (500)", async () => new Response(null, { status: 500 })],
		["a body without markup", async () => Response.json({ w: 728, h: 90 })],
		[
			"a network error",
			async (): Promise<Response> => {
				throw new TypeError("offline");
			},
		],
	])(
		"on %s says «No ad right now» and keeps its full size",
		async (_case, answer) => {
			fetchMock.mockImplementation(answer);
			render(<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />);

			expect(await screen.findByText(AD_SLOT_TEXT.empty)).toBeInTheDocument();
			const box = document.getElementById(HOUSE_TOP_SLOT_ID);
			expect(box?.style.width).toBe("728px");
			expect(box?.style.height).toBe("90px");
			expect(frameIn(HOUSE_TOP_SLOT_ID)).toBeNull();
			expect(bidWon).not.toHaveBeenCalled();
		},
	);

	it("a frame that never answers turns into «No ad right now» and counts no win", async () => {
		vi.useFakeTimers();
		try {
			render(<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />);
			await vi.waitFor(() => expect(frameIn(HOUSE_TOP_SLOT_ID)).not.toBeNull());
			playAdFrames("silent");

			await act(() => vi.runAllTimersAsync());

			expect(screen.getByText(AD_SLOT_TEXT.empty)).toBeInTheDocument();
			expect(frameIn(HOUSE_TOP_SLOT_ID)).toBeNull();
			expect(bidWon).not.toHaveBeenCalled();
		} finally {
			vi.useRealTimers();
		}
	});

	it("an answer that comes after the page is left draws nothing and counts no win", async () => {
		let answer: (r: Response) => void = () => {};
		fetchMock.mockImplementation(
			() => new Promise<Response>((resolve) => (answer = resolve)),
		);
		const { unmount } = render(
			<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />,
		);
		await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		const box = document.getElementById(HOUSE_TOP_SLOT_ID);

		unmount();
		await act(async () => answer(bidAnswer()));
		await settle();

		// Nothing is drawn into the box the page has dropped
		expect(box?.querySelector("iframe")).toBeNull();
		expect(bidWon).not.toHaveBeenCalled();
	});

	it("a slot that leaves before its module loads never asks the ad server", async () => {
		const { unmount } = render(
			<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />,
		);
		unmount();
		await settle();

		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("a frame that answers after the page is left counts no win", async () => {
		const { unmount } = render(
			<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />,
		);
		await waitFor(() => expect(frameIn(HOUSE_TOP_SLOT_ID)).not.toBeNull());
		const { answerLater } = playAdFrames("held");

		unmount();
		for (const answerNow of answerLater) answerNow();
		await settle();

		expect(answerLater).toHaveLength(1);
		expect(bidWon).not.toHaveBeenCalled();
	});

	it("in StrictMode asks once, draws one frame and counts one win", async () => {
		render(
			<StrictMode>
				<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />
			</StrictMode>,
		);

		await waitFor(() => expect(frameIn(HOUSE_TOP_SLOT_ID)).not.toBeNull());
		playAdFrames();
		await waitFor(() => expect(bidWon).toHaveBeenCalledTimes(1));
		await settle();
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(
			document.getElementById(HOUSE_TOP_SLOT_ID)?.querySelectorAll("iframe"),
		).toHaveLength(1);
		expect(bidWon).toHaveBeenCalledTimes(1);
	});

	it("with ads switched off asks nothing and says «No ad right now»", async () => {
		vi.stubEnv("VITE_ENABLE_ADS", "false");
		render(<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />);

		expect(await screen.findByText(AD_SLOT_TEXT.empty)).toBeInTheDocument();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("without an ad module in the build asks nothing", async () => {
		vi.stubEnv("VITE_ADS_MODULE", "");
		render(<HouseAdSlot id={HOUSE_TOP_SLOT_ID} sizes={["728x90"]} />);

		expect(await screen.findByText(AD_SLOT_TEXT.empty)).toBeInTheDocument();
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe("HouseAd", () => {
	it.each([
		["top", HOUSE_TOP_SLOT_ID, "Top ad"],
		["bottom", HOUSE_BOTTOM_SLOT_ID, "More ads"],
	] as const)(
		"the %s one sits in its own named landmark with the «Advertisement» label",
		async (placement, id, name) => {
			render(<HouseAd placement={placement} />);

			const region = screen.getByRole("complementary", { name });
			expect(region.querySelector(`[id="${id}"]`)).not.toBeNull();
			expect(region).toHaveTextContent(AD_SLOT_TEXT.label);
			await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
		},
	);
});
