import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureException } from "@/lib/sentry";
import { reportError, tryOrThrow, trySyncOrThrow } from "./errors";

vi.mock("@/lib/sentry", () => ({ captureException: vi.fn() }));

const sendBeacon = vi.fn(() => true);
const fetchMock = vi.fn(() => Promise.resolve(new Response(null)));

beforeEach(() => {
	vi.mocked(captureException).mockReset();
	sendBeacon.mockClear();
	fetchMock.mockClear();
	Object.defineProperty(navigator, "sendBeacon", {
		value: sendBeacon,
		configurable: true,
	});
	vi.stubGlobal("fetch", fetchMock);
	vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("reportError", () => {
	it("hands the error and its context to Sentry", () => {
		const err = new Error("boom");
		reportError(err, { where: "test" });

		expect(captureException).toHaveBeenCalledWith(err, {
			extra: { where: "test" },
		});
	});

	it("sends nothing to the app origin (no beacon, no fetch)", () => {
		reportError(new Error("boom"));

		expect(sendBeacon).not.toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("reports non-Error values too", () => {
		reportError("plain string");

		expect(captureException).toHaveBeenCalledWith("plain string", {
			extra: {},
		});
	});

	it("never throws when the Sentry SDK throws", () => {
		vi.mocked(captureException).mockImplementation(() => {
			throw new Error("sdk broke");
		});

		expect(() => reportError(new Error("boom"))).not.toThrow();
	});
});

describe("tryOrThrow / trySyncOrThrow", () => {
	it("reports with the label and rethrows (async)", async () => {
		const err = new Error("async fail");

		await expect(
			tryOrThrow("load:feed", () => Promise.reject(err)),
		).rejects.toBe(err);
		expect(captureException).toHaveBeenCalledWith(err, {
			extra: { where: "load:feed" },
		});
	});

	it("reports with the label and rethrows (sync)", () => {
		const err = new Error("sync fail");

		expect(() =>
			trySyncOrThrow("parse:config", () => {
				throw err;
			}),
		).toThrow(err);
		expect(captureException).toHaveBeenCalledWith(err, {
			extra: { where: "parse:config" },
		});
	});

	it("returns the value and reports nothing on success", async () => {
		await expect(tryOrThrow("ok", () => Promise.resolve(42))).resolves.toBe(42);
		expect(trySyncOrThrow("ok", () => "v")).toBe("v");
		expect(captureException).not.toHaveBeenCalled();
	});
});
