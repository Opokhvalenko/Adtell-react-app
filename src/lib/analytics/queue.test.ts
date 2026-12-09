import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BaseEvent } from "./events";

const mocks = vi.hoisted(() => ({
	send: vi.fn<
		(events: unknown[], opts?: { unloading?: boolean }) => Promise<void>
	>(),
	reportError: vi.fn(),
}));
vi.mock("@/reporting/client-analytics", () => ({
	sendAnalyticsBatch: mocks.send,
}));
vi.mock("@/reporting/errors", () => ({ reportError: mocks.reportError }));

const BATCH = 3;
const INTERVAL_S = 2;
const INTERVAL_MS = INTERVAL_S * 1000;

function event(n: number): BaseEvent {
	return { event: "pageLoad", ts: n, page: "/", sid: "s" };
}

/**
 * The flags are read when the module loads, so every test loads a fresh copy. Earlier copies
 * keep their page listeners, but their queues are already empty, so they send nothing.
 */
async function loadQueue(enabled = true) {
	vi.stubEnv("VITE_ENABLE_REPORTING", String(enabled));
	vi.stubEnv("VITE_REPORTING_BATCH", String(BATCH));
	vi.stubEnv("VITE_REPORTING_INTERVAL", String(INTERVAL_S));
	vi.resetModules();
	return import("./queue");
}

function sentBatches(): number[][] {
	return mocks.send.mock.calls.map(([events]) =>
		(events as BaseEvent[]).map((e) => e.ts),
	);
}

describe("analytics queue", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		mocks.send.mockReset().mockResolvedValue(undefined);
		mocks.reportError.mockReset();
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllEnvs();
	});

	it("sends at once when the batch is full", async () => {
		const { enqueue } = await loadQueue();
		for (const n of [1, 2, 3]) enqueue(event(n));
		expect(sentBatches()).toEqual([[1, 2, 3]]);
	});

	it("sends a smaller batch when the interval ends", async () => {
		const { enqueue } = await loadQueue();
		enqueue(event(1));
		enqueue(event(2));
		await vi.advanceTimersByTimeAsync(INTERVAL_MS - 1);
		expect(mocks.send).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(sentBatches()).toEqual([[1, 2]]);
	});

	it("flushes on pagehide as an unloading send", async () => {
		const { enqueue } = await loadQueue();
		enqueue(event(1));
		window.dispatchEvent(new Event("pagehide"));
		expect(sentBatches()).toEqual([[1]]);
		expect(mocks.send.mock.calls[0][1]).toEqual({ unloading: true });
	});

	it("flushes when the tab is hidden, not when it becomes visible", async () => {
		const { enqueue } = await loadQueue();
		const visibility = vi.spyOn(document, "visibilityState", "get");

		enqueue(event(1));
		visibility.mockReturnValue("visible");
		document.dispatchEvent(new Event("visibilitychange"));
		expect(mocks.send).not.toHaveBeenCalled();

		visibility.mockReturnValue("hidden");
		document.dispatchEvent(new Event("visibilitychange"));
		expect(sentBatches()).toEqual([[1]]);
		visibility.mockRestore();
	});

	it("sends nothing when reporting is off", async () => {
		const { enqueue } = await loadQueue(false);
		for (const n of [1, 2, 3, 4]) enqueue(event(n));
		await vi.advanceTimersByTimeAsync(INTERVAL_MS);
		window.dispatchEvent(new Event("pagehide"));
		expect(mocks.send).not.toHaveBeenCalled();
	});

	it("reports a failed send and drops that batch (no retry, no growth)", async () => {
		mocks.send.mockRejectedValueOnce(new Error("offline"));
		const { enqueue } = await loadQueue();
		for (const n of [1, 2, 3]) enqueue(event(n));
		await vi.advanceTimersByTimeAsync(0);
		expect(mocks.reportError).toHaveBeenCalledWith(expect.any(Error), {
			where: "analytics:flush",
			batchSize: BATCH,
		});

		enqueue(event(4));
		await vi.advanceTimersByTimeAsync(INTERVAL_MS);
		expect(sentBatches()).toEqual([[1, 2, 3], [4]]);
	});
});

describe("getSid", () => {
	it("keeps one session id per browser", async () => {
		localStorage.removeItem("sid");
		const { getSid } = await loadQueue();
		const sid = getSid();
		expect(sid).toMatch(/^[a-z0-9]+$/);
		expect(getSid()).toBe(sid);
	});

	it("falls back to an in-memory id when storage throws", async () => {
		const { getSid } = await loadQueue();
		const get = vi
			.spyOn(Storage.prototype, "getItem")
			.mockImplementation(() => {
				throw new Error("blocked");
			});
		expect(getSid()).toMatch(/^mem_/);
		get.mockRestore();
	});
});
