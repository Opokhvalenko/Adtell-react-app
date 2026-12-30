import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	answerAuction,
	answerWithBids,
	type FakePbjs,
	fakePbjs,
	loadModule,
	mountSlot,
	SHORT_MS,
} from "./adsTestUtils";

// The deployed build has GAM off; these tests turn it on
vi.mock("virtual:ads-config", async () => ({
	...(await vi.importActual<object>("@/test/mocks/virtual-ads-config")),
	ENABLE_GAM: true,
	GAM_NETWORK_CALLS: true,
}));

const TOP = "ad-top-adtelligent";
const LEFT = "ad-left-adtelligent";
/** Filled by Prebid only: the module defines no GPT slot for it. */
const PREBID_ONLY = "ad-mobile-bidmatic";

type FakeSlot = {
	id: string;
	getSlotElementId: () => string;
	addService: () => void;
	setTargeting: () => void;
};
type RenderEnded = { slot: FakeSlot; isEmpty: boolean; size?: number[] };

/** A GPT stand-in: commands run at once, slots and calls are recorded. */
function fakeGoogletag() {
	const slots: FakeSlot[] = [];
	const listeners: { slotRenderEnded?: (ev: RenderEnded) => void } = {};
	const pubads = {
		setTargeting: vi.fn(),
		refresh: vi.fn(),
		getSlots: () => slots,
		addEventListener: vi.fn(
			(name: "slotRenderEnded", fn: (ev: RenderEnded) => void) => {
				listeners[name] = fn;
			},
		),
		disableInitialLoad: vi.fn(),
		enableSingleRequest: vi.fn(),
		setCentering: vi.fn(),
		setRequestNonPersonalizedAds: vi.fn(),
	};
	return {
		apiReady: true,
		cmd: { push: (fn: () => void) => fn() },
		pubads: () => pubads,
		pubadsMock: pubads,
		listeners,
		slots,
		enableServices: vi.fn(),
		// Like GPT: display() puts its own empty box into the slot before any ad arrives
		display: vi.fn((id: string) => {
			const box = document.createElement("div");
			box.id = `google_ads_iframe_/1234567/${id}_0__container__`;
			document.getElementById(id)?.append(box);
		}),
		defineSlot: vi.fn((_path: string, _sizes: unknown, id: string) => {
			const slot: FakeSlot = {
				id,
				getSlotElementId: () => id,
				addService: vi.fn(),
				setTargeting: vi.fn(),
			};
			slots.push(slot);
			return slot;
		}),
		destroySlots: vi.fn((list: FakeSlot[]) => {
			for (const s of list) slots.splice(slots.indexOf(s), 1);
			return true;
		}),
	};
}

async function start(call: Promise<unknown>): Promise<void> {
	await vi.advanceTimersByTimeAsync(SHORT_MS);
	await call;
}

describe("GPT slots in a single-page app (GAM on)", () => {
	let pbjs: FakePbjs;
	let gt: ReturnType<typeof fakeGoogletag>;

	beforeEach(() => {
		vi.useFakeTimers();
		pbjs = fakePbjs();
		answerWithBids(pbjs);
		gt = fakeGoogletag();
		Object.assign(window, { pbjs, googletag: gt });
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
		history.replaceState({}, "", "/");
		Reflect.deleteProperty(window, "pbjs");
		Reflect.deleteProperty(window, "googletag");
		Reflect.deleteProperty(window, "__ads");
	});

	it("Home → Stats → Home: the old slot is destroyed and the new element is displayed", async () => {
		const first = mountSlot(TOP);
		const { initAds, unmount } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		const oldSlot = gt.slots[0];

		// Stats: the slot's element leaves the page, AdSlot's cleanup calls unmount
		first.remove();
		unmount(TOP);
		expect(gt.destroySlots).toHaveBeenCalledWith([oldSlot]);

		// Home again: React mounts a new element with the same id
		mountSlot(TOP);
		await start(initAds());

		expect(gt.defineSlot).toHaveBeenCalledTimes(2);
		expect(gt.display).toHaveBeenCalledTimes(2);
	});

	it("an element replaced without an unmount still gets its own slot", async () => {
		const first = mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		const oldSlot = gt.slots[0];

		first.remove();
		mountSlot(TOP);
		await start(initAds());

		expect(gt.destroySlots).toHaveBeenCalledWith([oldSlot]);
		expect(gt.display).toHaveBeenCalledTimes(2);
	});

	it("unmount while the element is still on the page keeps its slot", async () => {
		mountSlot(TOP);
		const { initAds, unmount } = await loadModule();
		await start(initAds());

		unmount(TOP);

		expect(gt.destroySlots).not.toHaveBeenCalled();
	});

	it("a late render event for a destroyed slot does not touch the new element", async () => {
		const first = mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		const oldSlot = gt.slots[0];

		first.remove();
		const next = mountSlot(TOP);
		// The new auction has not answered yet
		await start(initAds());

		gt.listeners.slotRenderEnded?.({ slot: oldSlot, isEmpty: true });

		expect(next.textContent).not.toContain("No ad right now");
	});

	it("refresh asks GPT only for the slots of this auction that are still on the page", async () => {
		mountSlot(TOP);
		const left = mountSlot(LEFT);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		const [topSlot, leftSlot] = gt.slots;
		expect(gt.pubadsMock.refresh).toHaveBeenLastCalledWith([topSlot, leftSlot]);

		left.remove();
		await start(refreshAds());
		await answerAuction(pbjs, 1);

		expect(gt.pubadsMock.refresh).toHaveBeenLastCalledWith([topSlot]);
	});

	it("a code whose GPT element is gone, or that has no GPT slot, is never refreshed", async () => {
		mountSlot(TOP);
		const left = mountSlot(LEFT);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);
		const refreshes = gt.pubadsMock.refresh.mock.calls.length;

		// The left element leaves, but a caller still names its code
		left.remove();
		await start(refreshAds([LEFT]));
		await answerAuction(pbjs, 1);
		expect(gt.pubadsMock.refresh).toHaveBeenCalledTimes(refreshes);

		// A Prebid-only slot (no GPT slot is defined for it)
		mountSlot(PREBID_ONLY);
		await start(initAds());
		await answerAuction(pbjs, 2);
		await start(refreshAds([PREBID_ONLY]));
		await answerAuction(pbjs, 3);
		expect(gt.pubadsMock.refresh).toHaveBeenCalledTimes(refreshes);
		expect(gt.defineSlot).not.toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			PREBID_ONLY,
		);
	});

	it("a new GPT slot still gets an auction although GPT already put its box into it", async () => {
		mountSlot(TOP);
		const { initAds } = await loadModule();
		await start(initAds());

		expect(gt.display).toHaveBeenCalledTimes(1);
		expect(pbjs.requestBids.mock.calls[0][0].adUnitCodes).toEqual([TOP]);
	});

	it("the GPT section follows the page of each auction", async () => {
		history.replaceState({}, "", "/ads/demo");
		mountSlot(TOP);
		const { initAds, refreshAds } = await loadModule();
		await start(initAds());
		await answerAuction(pbjs, 0);

		history.replaceState({}, "", "/");
		await start(refreshAds());

		expect(gt.pubadsMock.setTargeting).toHaveBeenLastCalledWith(
			"section",
			"home",
		);
	});
});
