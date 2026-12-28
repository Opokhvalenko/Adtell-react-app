import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	GOOGLE_AD_MESSAGE,
	GOOGLE_AD_ORIGIN,
	GOOGLE_AD_PARENT_ORIGIN,
	GOOGLE_AD_REFRESH,
	GOOGLE_AD_SIZE,
	GOOGLE_AD_SRC,
	GOOGLE_AD_UNIT,
	GOOGLE_AD_WAIT_MS,
} from "@/features/ads/googleAd";

const GPT_SRC = "https://securepubads.g.doubleclick.net/tag/js/gpt.js";
const PAGE_FILE = resolve(
	__dirname,
	"../../public",
	new URL(GOOGLE_AD_SRC).pathname.slice(1),
);
const page = existsSync(PAGE_FILE) ? readFileSync(PAGE_FILE, "utf8") : "";
const pageScript = /<script>([\s\S]*?)<\/script>/.exec(page)?.[1] ?? "";

type MessageListener = (event: {
	origin: string;
	source: unknown;
	data: unknown;
}) => void;
type FakeScript = { src?: string; async?: boolean; onerror?: () => void };
type Callback = () => void;

/**
 * Runs the page's script against a stand-in window: jsdom has no real frames or second origin
 * (e2e and the two-address check run the real page). The script reaches every global through
 * `window` and `document`, so these stand-ins are all it sees.
 */
function runPage({ origin = GOOGLE_AD_ORIGIN, framed = true } = {}) {
	const posted: Array<[unknown, string]> = [];
	const parent = {
		postMessage: (data: unknown, target: string) => posted.push([data, target]),
	};
	const scripts: FakeScript[] = [];
	const listeners: MessageListener[] = [];
	const win: Record<string, unknown> = {
		location: { origin },
		addEventListener: (type: string, listener: MessageListener) => {
			if (type === "message") listeners.push(listener);
		},
		setTimeout,
		clearTimeout,
	};
	win.parent = framed ? parent : win;
	win.top = framed ? parent : win;
	const doc = {
		createElement: (): FakeScript => ({}),
		head: { append: (el: FakeScript) => scripts.push(el) },
	};
	new Function("window", "document", pageScript)(win, doc);

	/** Stands in for gpt.js: runs what the page queued, as the real tag does once loaded. */
	const events: Record<string, (event: { isEmpty: boolean }) => void> = {};
	const pubads = {
		setPrivacySettings: vi.fn(),
		addEventListener: (
			name: string,
			fn: (event: { isEmpty: boolean }) => void,
		) => {
			events[name] = fn;
		},
		refresh: vi.fn(),
	};
	const tag = {
		cmd: { push: (fn: Callback) => fn() },
		pubads: () => pubads,
		defineSlot: vi.fn(() => ({ addService: vi.fn() })),
		enableServices: vi.fn(),
		display: vi.fn(),
	};
	const loadTag = () => {
		const queued =
			(win.googletag as { cmd: Callback[] } | undefined)?.cmd ?? [];
		win.googletag = tag;
		for (const fn of queued) fn();
	};
	const send = (
		data: unknown,
		from: { origin?: string; source?: unknown } = {},
	) => {
		for (const listener of listeners)
			listener({
				origin: from.origin ?? GOOGLE_AD_PARENT_ORIGIN,
				source: "source" in from ? from.source : parent,
				data,
			});
	};
	return { posted, scripts, listeners, loadTag, events, pubads, tag, send };
}

const states = (posted: Array<[unknown, string]>) =>
	posted.map(([data]) => data);

describe("public/google-ad.html", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("exists where the Ad Demo frame points", () => {
		expect(page).not.toBe("");
		expect(pageScript).not.toBe("");
	});

	it("on any host but the ads one, it loads nothing and listens to nothing", () => {
		const run = runPage({ origin: GOOGLE_AD_PARENT_ORIGIN });
		expect(run.scripts).toEqual([]);
		expect(run.posted).toEqual([]);
		expect(run.listeners).toEqual([]);
	});

	it("opened on its own, not in a frame, it loads nothing and listens to nothing", () => {
		const run = runPage({ framed: false });
		expect(run.scripts).toEqual([]);
		expect(run.posted).toEqual([]);
		expect(run.listeners).toEqual([]);
	});

	it("in a frame on the ads host, it loads Google's tag and asks for one non-personalised ad", () => {
		const run = runPage();
		expect(run.scripts).toHaveLength(1);
		expect(run.scripts[0]?.src).toBe(GPT_SRC);
		expect(run.scripts[0]?.async).toBe(true);
		expect(states(run.posted)).toEqual([GOOGLE_AD_MESSAGE.loading]);

		run.loadTag();
		expect(run.pubads.setPrivacySettings).toHaveBeenCalledWith({
			nonPersonalizedAds: true,
		});
		const [unit, size, id] = run.tag.defineSlot.mock.calls[0] as unknown as [
			string,
			number[],
			string,
		];
		expect(unit).toBe(GOOGLE_AD_UNIT);
		expect(size).toEqual([GOOGLE_AD_SIZE.width, GOOGLE_AD_SIZE.height]);
		expect(page).toContain(`id="${id}"`);
		expect(run.tag.enableServices).toHaveBeenCalledTimes(1);
		expect(run.tag.display).toHaveBeenCalledWith(id);
	});

	it.each([
		[false, GOOGLE_AD_MESSAGE.shown],
		[true, GOOGLE_AD_MESSAGE.empty],
	])(
		"says what Google answered (isEmpty %s) and nothing more",
		(isEmpty, said) => {
			const run = runPage();
			run.loadTag();
			run.events.slotRenderEnded?.({ isEmpty });
			vi.advanceTimersByTime(GOOGLE_AD_WAIT_MS);
			expect(states(run.posted)).toEqual([GOOGLE_AD_MESSAGE.loading, said]);
		},
	);

	it("says «blocked» when Google does not answer in time", () => {
		const run = runPage();
		vi.advanceTimersByTime(GOOGLE_AD_WAIT_MS - 1);
		expect(states(run.posted)).toEqual([GOOGLE_AD_MESSAGE.loading]);
		vi.advanceTimersByTime(1);
		expect(states(run.posted)).toEqual([
			GOOGLE_AD_MESSAGE.loading,
			GOOGLE_AD_MESSAGE.blocked,
		]);
	});

	it("says «blocked» when the tag script fails to load", () => {
		const run = runPage();
		const onerror = run.scripts[0]?.onerror;
		expect(onerror).toBeTypeOf("function");
		onerror?.();
		// at once, not when the wait ends; and the wait then adds nothing
		expect(states(run.posted)).toEqual([
			GOOGLE_AD_MESSAGE.loading,
			GOOGLE_AD_MESSAGE.blocked,
		]);
		vi.advanceTimersByTime(GOOGLE_AD_WAIT_MS);
		expect(states(run.posted)).toHaveLength(2);
	});

	it("posts only to the site's origin", () => {
		const run = runPage();
		run.loadTag();
		run.events.slotRenderEnded?.({ isEmpty: false });
		expect(run.posted.map(([, target]) => target)).toEqual([
			GOOGLE_AD_PARENT_ORIGIN,
			GOOGLE_AD_PARENT_ORIGIN,
		]);
	});

	it("refreshes the ad on «refresh» from the site's frame parent", () => {
		const run = runPage();
		run.loadTag();
		run.events.slotRenderEnded?.({ isEmpty: false });
		run.send(GOOGLE_AD_REFRESH);
		expect(run.pubads.refresh).toHaveBeenCalledTimes(1);
		expect(states(run.posted).at(-1)).toBe(GOOGLE_AD_MESSAGE.loading);
	});

	it.each([
		["another origin", { origin: "https://evil.example" }],
		["the ads origin itself", { origin: GOOGLE_AD_ORIGIN }],
		["another window", { source: {} }],
	])("ignores «refresh» from %s", (_name, from) => {
		const run = runPage();
		run.loadTag();
		run.send(GOOGLE_AD_REFRESH, from);
		expect(run.pubads.refresh).not.toHaveBeenCalled();
		expect(states(run.posted)).toEqual([GOOGLE_AD_MESSAGE.loading]);
	});

	it("ignores any other message from the site", () => {
		const run = runPage();
		run.loadTag();
		run.send("refresh");
		run.send({ type: GOOGLE_AD_REFRESH });
		expect(run.pubads.refresh).not.toHaveBeenCalled();
	});
});
