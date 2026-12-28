import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
	fakePbjs,
	lastAuctionId,
	loadModule,
	mountSlot,
	SHORT_MS,
	settle,
	WATCHDOG_MS,
} from "./adsTestUtils";

/** The Adtelligent test account the demo bids with (modules/prebid.auction.js). */
const ADTELLIGENT_TEST_AID = 350975;
/** Bidmatic's test source from Prebid's bidder page (docs.prebid.org/dev-docs/bidders/bidmatic.html). */
const BIDMATIC_TEST_SOURCE = 886409;

describe("initAds", () => {
	let pbjs: ReturnType<typeof fakePbjs>;

	beforeEach(() => {
		vi.useFakeTimers();
		pbjs = fakePbjs();
		Object.assign(window, { pbjs });
		// The own ad server is not under test: no direct-sold line items
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("[]", { status: 200 })),
		);
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		document.body.replaceChildren();
		document.head.replaceChildren();
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "__ads");
		Reflect.deleteProperty(window, "__analytics");
	});

	it("a page with no slots at boot does not use up the setup: a slot mounted later gets a hooked auction", async () => {
		const { initAds } = await loadModule();

		// Boot on a page without ad slots (sign-in, Stats): gives up after the idle wait
		await settle(initAds());
		expect(pbjs.onEvent).not.toHaveBeenCalled();
		expect(pbjs.requestBids).not.toHaveBeenCalled();

		// Then the visitor opens Ad Demo, whose preview slot mounts now
		mountSlot("ad-right-bidmatic");
		await settle(initAds());

		// Event hooks are what Ad Demo's live log and the analytics read
		expect(pbjs.onEvent).toHaveBeenCalledWith("bidWon", expect.any(Function));
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
		expect(pbjs.requestBids.mock.calls[0][0].adUnitCodes).toEqual([
			"ad-right-bidmatic",
		]);
	});

	it("asks Adtelligent with the demo's test account", async () => {
		mountSlot("ad-top-adtelligent");
		const { initAds } = await loadModule();

		await settle(initAds());

		expect(pbjs.addAdUnits).toHaveBeenCalledWith([
			expect.objectContaining({
				code: "ad-top-adtelligent",
				bids: [
					{ bidder: "adtelligent", params: { aid: ADTELLIGENT_TEST_AID } },
				],
			}),
		]);
	});

	it("asks Bidmatic, with its documented test source, on the right and the phone slot only", async () => {
		const slots = [
			"ad-top-adtelligent",
			"ad-left-adtelligent",
			"ad-right-bidmatic",
			"ad-mobile-bidmatic",
		];
		for (const id of slots) mountSlot(id);
		const { initAds } = await loadModule();

		await settle(initAds());

		const units: Array<{ code: string; bids: unknown[] }> =
			pbjs.addAdUnits.mock.calls[0][0];
		const adtelligent = {
			bidder: "adtelligent",
			params: { aid: ADTELLIGENT_TEST_AID },
		};
		const bidmatic = {
			bidder: "bidmatic",
			params: { source: BIDMATIC_TEST_SOURCE },
		};
		expect(Object.fromEntries(units.map((u) => [u.code, u.bids]))).toEqual({
			"ad-top-adtelligent": [adtelligent],
			"ad-left-adtelligent": [adtelligent],
			"ad-right-bidmatic": [adtelligent, bidmatic],
			"ad-mobile-bidmatic": [adtelligent, bidmatic],
		});
		// The partners get bid requests only: no user-sync pixels or frames (Privacy says so)
		expect(pbjs.setConfig).toHaveBeenCalledWith(
			expect.objectContaining({
				userSync: expect.objectContaining({ syncEnabled: false }),
			}),
		);
	});

	it("sets the page up only once, however many times it is called", async () => {
		mountSlot("ad-right-bidmatic");
		const { initAds } = await loadModule();

		await settle(initAds());
		const hooks = pbjs.onEvent.mock.calls.length;

		await settle(initAds());

		// The setup's own work: one Prebid config, events hooked once
		expect(pbjs.setConfig).toHaveBeenCalledTimes(1);
		expect(pbjs.onEvent).toHaveBeenCalledTimes(hooks);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});

	it("two calls at once (boot and Ad Demo) run one auction, then one more for slots that came meanwhile", async () => {
		mountSlot("ad-right-bidmatic");
		const { initAds } = await loadModule();

		const boot = initAds();
		const demo = initAds();
		// Short of the guard's watchdog: the first auction is still running
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		await Promise.all([boot, demo]);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);

		// The first auction ends with no bids: the waiting call runs now and sees the new slot
		mountSlot("ad-top-adtelligent");
		await pbjs.requestBids.mock.calls[0][0].bidsBackHandler();
		await vi.advanceTimersByTimeAsync(SHORT_MS);

		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
		expect(pbjs.requestBids.mock.calls[1][0].adUnitCodes).toContain(
			"ad-top-adtelligent",
		);
	});

	it("an auction that never reports back does not block every later one", async () => {
		mountSlot("ad-right-bidmatic");
		const { initAds } = await loadModule();

		// requestBids never calls back (Prebid threw inside its queue)
		await settle(initAds());
		await settle(initAds());

		// The guard opened by itself and ran the call that waited
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});

	it("a failed Prebid load is tried again by the next call", async () => {
		mountSlot("ad-right-bidmatic");
		const adModuleLoad = vi.fn();
		Object.assign(window, { __analytics: { adModuleLoad } });
		const offline = fakePbjs(false);
		Object.assign(window, { pbjs: offline });
		const { initAds } = await loadModule();

		// The outcome is read at once, so the rejection is never left unhandled
		const first = initAds().then(
			() => "loaded",
			() => "failed",
		);
		await vi.advanceTimersByTimeAsync(0);
		const failed = document.querySelector<HTMLScriptElement>(
			'script[src*="/prebid/"]',
		);
		expect(failed).not.toBeNull();
		failed?.dispatchEvent(new Event("error"));
		expect(await settle(first)).toBe("failed");
		// The failed tag is gone, so it cannot count as loaded
		expect(document.querySelector('script[src*="/prebid/"]')).toBeNull();
		expect(adModuleLoad).not.toHaveBeenCalled();

		// Back online: Prebid is there now
		Object.assign(window, { pbjs });
		await settle(initAds());
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
		expect(adModuleLoad).toHaveBeenCalledTimes(1);
	});

	it("reports the loaded ad module once per page, before the first auction", async () => {
		mountSlot("ad-right-bidmatic");
		const adModuleLoad = vi.fn();
		Object.assign(window, { __analytics: { adModuleLoad } });
		const { initAds } = await loadModule();

		await settle(initAds());
		await settle(initAds());

		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
		expect(adModuleLoad).toHaveBeenCalledTimes(1);
		expect(adModuleLoad.mock.invocationCallOrder[0]).toBeLessThan(
			pbjs.requestBids.mock.invocationCallOrder[0],
		);
	});

	it("a page without slots does not report the ad module", async () => {
		const adModuleLoad = vi.fn();
		Object.assign(window, { __analytics: { adModuleLoad } });
		const { initAds } = await loadModule();

		await settle(initAds());

		expect(adModuleLoad).not.toHaveBeenCalled();
	});

	it("a report that throws does not stop the auction", async () => {
		mountSlot("ad-right-bidmatic");
		const adModuleLoad = vi.fn(() => {
			throw new Error("reporting is broken");
		});
		Object.assign(window, { __analytics: { adModuleLoad } });
		const { initAds } = await loadModule();

		await settle(initAds());

		expect(adModuleLoad).toHaveBeenCalledTimes(1);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
	});

	it("Refresh during a running auction waits for it instead of running a second one", async () => {
		mountSlot("ad-right-bidmatic");
		const { initAds, refreshAds } = await loadModule();

		const boot = initAds();
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		await boot;
		await refreshAds();
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);

		await pbjs.requestBids.mock.calls[0][0].bidsBackHandler();
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});

	it("a late answer from an auction the watchdog gave up on does not end the next one", async () => {
		mountSlot("ad-right-bidmatic");
		const { initAds, requestAndDisplay } = await loadModule();

		// Auction A never answers in time; a call waits behind it
		const boot = initAds();
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		await boot;
		await requestAndDisplay();
		// The watchdog ends A and runs the waiting call: auction B
		await vi.advanceTimersByTimeAsync(WATCHDOG_MS);
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);

		// A answers late: B must still hold the guard
		await pbjs.requestBids.mock.calls[0][0].bidsBackHandler();
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		await requestAndDisplay();
		expect(pbjs.requestBids).toHaveBeenCalledTimes(2);
	});

	it("an error before the bid request still opens the guard", async () => {
		mountSlot("ad-right-bidmatic");
		const { requestAndDisplay } = await loadModule();

		// A unit list that cannot be read; the outcome is read at once (no unhandled rejection)
		const broken = requestAndDisplay([null] as unknown as undefined).then(
			() => "ok",
			(err: unknown) => err,
		);
		// Well short of the watchdog: only the error path itself may open the guard
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		expect(await broken).toBeInstanceOf(TypeError);

		const next = requestAndDisplay();
		await vi.advanceTimersByTimeAsync(SHORT_MS);
		await next;
		expect(pbjs.requestBids).toHaveBeenCalledTimes(1);
	});

	it("a late bid that wins two slots fills one, and the other still ends as the empty bar", async () => {
		mountSlot("ad-top-adtelligent");
		mountSlot("ad-right-bidmatic");
		// No bids at the first pass; then one creative (same adId) answers for both slots
		let late = false;
		const sameCreative = (code: string) => ({
			adId: "same-creative",
			auctionId: lastAuctionId(pbjs),
			adUnitCode: code,
			bidder: "other",
			bidderCode: "other",
			cpm: 1,
			width: 300,
			height: 250,
			ad: "<b>ad</b>",
		});
		Object.assign(pbjs, {
			getBidResponsesForAdUnitCode: (code: string) => ({
				bids: late ? [sameCreative(code)] : [],
			}),
		});
		const { requestAndDisplay } = await loadModule();

		const run = requestAndDisplay();
		await vi.advanceTimersByTimeAsync(0);
		await run;
		await pbjs.requestBids.mock.calls[0][0].bidsBackHandler();
		late = true;
		await vi.advanceTimersByTimeAsync(SHORT_MS);

		const slot = (id: string) => document.getElementById(id);
		expect(slot("ad-top-adtelligent")?.querySelector("iframe")).not.toBeNull();
		// Not a blank placeholder box: the repeat was dropped and its slot finished
		expect(slot("ad-right-bidmatic")?.textContent).toContain("No ad right now");
	});
});
