import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	LEFT_SLOT_ID,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "@/components/ads/placements";
import {
	ADS_DEBUG_LOG_MAX,
	ADS_LOG_MAX,
	pushAdsLog,
} from "../../../modules/adsLog.js";
import {
	answerAuction,
	answerWithBids,
	fakePbjs,
	loadModule,
	mountSlot,
	SHORT_MS,
} from "./adsTestUtils";
import { ADS_DEBUG_LIMITS } from "./debugText";

type Entry = { ts: number; type: string; payload?: unknown };

const entry = (n: number): Entry => ({ ts: n, type: `e${n}` });

/** A full log, newest first as the modules keep it: e{max-1} … e0. */
function fullLog(max: number): Entry[] {
	return Array.from({ length: max }, (_, i) => entry(max - 1 - i));
}

const logged = () => (window.__adslog ?? []) as Entry[];

afterEach(() => {
	Reflect.deleteProperty(window, "__adslog");
});

describe("pushAdsLog", () => {
	it("an empty log gets its first entry", () => {
		window.__adslog = [];
		pushAdsLog(entry(1), ADS_LOG_MAX);
		expect(logged()).toEqual([entry(1)]);
	});

	it("a full log stays at the cap: the new entry is first and the oldest is gone", () => {
		window.__adslog = fullLog(ADS_LOG_MAX);
		pushAdsLog(entry(ADS_LOG_MAX), ADS_LOG_MAX);
		const log = logged();
		expect(log).toHaveLength(ADS_LOG_MAX);
		expect(log[0]).toEqual(entry(ADS_LOG_MAX));
		expect(log[1]).toEqual(entry(ADS_LOG_MAX - 1));
		expect(log.at(-1)).toEqual(entry(1));
		expect(log).not.toContainEqual(entry(0));
	});

	it("keeps the same array, so a reader holding it sees the new entry", () => {
		const log: Entry[] = [];
		window.__adslog = log;
		pushAdsLog(entry(1), ADS_LOG_MAX);
		expect(window.__adslog).toBe(log);
	});

	it("the debug cap keeps more entries than the normal one", () => {
		window.__adslog = fullLog(ADS_LOG_MAX);
		pushAdsLog(entry(ADS_LOG_MAX), ADS_DEBUG_LOG_MAX);
		expect(logged()).toHaveLength(ADS_LOG_MAX + 1);
	});

	it.each([
		["not a number", Number.NaN],
		["negative", -1],
		["fractional", 1.5],
	])(
		"a cap that is %s falls back to the normal cap instead of throwing",
		(_name, max) => {
			window.__adslog = fullLog(ADS_LOG_MAX);
			expect(() => pushAdsLog(entry(ADS_LOG_MAX), max)).not.toThrow();
			expect(logged()).toHaveLength(ADS_LOG_MAX);
			expect(logged()[0]).toEqual(entry(ADS_LOG_MAX));
		},
	);

	it("a missing cap falls back to the normal cap", () => {
		window.__adslog = fullLog(ADS_LOG_MAX);
		Reflect.apply(pushAdsLog, undefined, [entry(ADS_LOG_MAX)]);
		expect(logged()).toHaveLength(ADS_LOG_MAX);
	});

	it("the debug cap is the debug page's largest row limit", () => {
		expect(ADS_DEBUG_LOG_MAX).toBe(Math.max(...ADS_DEBUG_LIMITS));
	});

	it.each([
		["missing", undefined],
		["an object", { length: 3 }],
		["a string", "log"],
	])("a log that is %s starts again as an array", (_name, value) => {
		Object.assign(window, { __adslog: value });
		pushAdsLog(entry(1), ADS_LOG_MAX);
		expect(logged()).toEqual([entry(1)]);
	});
});

/** The Prebid events the module subscribes to, by name, as `onEvent` received them. */
type Handlers = Map<string, (payload: unknown) => void>;

/**
 * How many auctions the normal cap must hold in full: the Ad Demo stats replay the log on mount,
 * so after a page change they still see the last auction and the one before it.
 */
const AUCTIONS_KEPT = 2;

describe("the log of one auction", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		window.__adslog = [];
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response(null, { status: 204 })),
		);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		document.body.replaceChildren();
		document.head.replaceChildren();
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "__ads");
	});

	it("an auction on the busiest page fits the cap with room for the one before it", async () => {
		const pbjs = fakePbjs();
		answerWithBids(pbjs);
		const handlers: Handlers = new Map();
		pbjs.onEvent.mockImplementation(
			(name: string, fn: (payload: unknown) => void) => handlers.set(name, fn),
		);
		Object.assign(window, { pbjs });
		// Every slot a desktop page can have
		const slots = [
			TOP_SLOT_ID,
			LEFT_SLOT_ID,
			RIGHT_SLOT_ID,
			"ad-right-beautiful",
		];
		for (const id of slots) mountSlot(id);

		const { initAds } = await loadModule();
		const started = initAds();
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		await started;
		// Real Prebid fires most of these once per auction and the bid events once per bidder
		// and slot (one bidder per slot); firing each one once per slot is the upper bound
		expect(handlers.size).toBeGreaterThan(0);
		for (const fire of handlers.values()) {
			for (const code of slots) fire({ adUnitCode: code });
		}
		await answerAuction(pbjs, 0);

		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
		expect(pbjs.requestBids.mock.calls[0][0].adUnitCodes).toHaveLength(
			slots.length,
		);
		const perAuction = logged().length;
		expect(perAuction).toBeGreaterThan(handlers.size * slots.length);
		expect(perAuction * AUCTIONS_KEPT).toBeLessThanOrEqual(ADS_LOG_MAX);
	});

	it("an auction in a long session does not grow a full log", async () => {
		window.__adslog = fullLog(ADS_LOG_MAX);
		const pbjs = fakePbjs();
		answerWithBids(pbjs);
		Object.assign(window, { pbjs });
		mountSlot(TOP_SLOT_ID);

		const { initAds } = await loadModule();
		const started = initAds();
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		await started;
		await answerAuction(pbjs, 0);

		const log = logged();
		expect(log).toHaveLength(ADS_LOG_MAX);
		expect(log[0].type).toMatch(/^hb:/);
		expect(log).not.toContainEqual(entry(0));
	});
});

/** A GPT stand-in with the calls google.only.js makes: commands run at once. */
function fakeGoogletag() {
	const listeners: { slotRenderEnded?: (ev: unknown) => void } = {};
	const slot = (id: string) => ({
		getSlotElementId: () => id,
		addService: vi.fn(),
		setTargeting: vi.fn(),
	});
	const pubads = {
		getSlots: () => [],
		addEventListener: (name: "slotRenderEnded", fn: (ev: unknown) => void) => {
			listeners[name] = fn;
		},
		disableInitialLoad: vi.fn(),
		enableSingleRequest: vi.fn(),
		setCentering: vi.fn(),
		setRequestNonPersonalizedAds: vi.fn(),
		setTargeting: vi.fn(),
	};
	return {
		apiReady: true,
		cmd: { push: (fn: () => void) => fn() },
		pubads: () => pubads,
		defineSlot: (_path: string, _sizes: unknown, id: string) => slot(id),
		enableServices: vi.fn(),
		display: vi.fn(),
		listeners,
		slot,
	};
}

/** google.only.js with the given GAM switch (its config is read once, at import). */
async function loadGoogleModule(gam: boolean) {
	vi.resetModules();
	vi.doMock("virtual:ads-config", async () => ({
		...(await vi.importActual<object>("@/test/mocks/virtual-ads-config")),
		ENABLE_GAM: gam,
		GAM_NETWORK_CALLS: gam,
	}));
	return import("../../../modules/google.only.js");
}

describe("the GAM-only module keeps the same cap", () => {
	afterEach(() => {
		vi.doUnmock("virtual:ads-config");
		document.body.replaceChildren();
		Reflect.deleteProperty(window, "googletag");
		Reflect.deleteProperty(window, "__ads");
	});

	it("GAM off: the empty-slot entry does not grow a full log", async () => {
		window.__adslog = fullLog(ADS_LOG_MAX);
		mountSlot("ad-top");
		const { initAds } = await loadGoogleModule(false);
		await initAds();
		const log = logged();
		expect(log).toHaveLength(ADS_LOG_MAX);
		expect(log[0]).toMatchObject({
			type: "gpt:slotRenderEnded",
			payload: { id: "ad-top", isEmpty: true },
		});
		expect(log).not.toContainEqual(entry(0));
	});

	it("GAM on: a render event does not grow a full log", async () => {
		window.__adslog = fullLog(ADS_LOG_MAX);
		const gt = fakeGoogletag();
		Object.assign(window, { googletag: gt });
		mountSlot("ad-top");
		const { initAds } = await loadGoogleModule(true);
		await initAds();
		gt.listeners.slotRenderEnded?.({
			slot: gt.slot("ad-top"),
			isEmpty: false,
			size: [728, 90],
		});
		const log = logged();
		expect(log).toHaveLength(ADS_LOG_MAX);
		expect(log[0]).toMatchObject({
			type: "gpt:slotRenderEnded",
			payload: { id: "ad-top", isEmpty: false },
		});
		expect(log).not.toContainEqual(entry(0));
	});
});
