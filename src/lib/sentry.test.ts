import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	onTestFinished,
	vi,
} from "vitest";

// Stable spies: `vi.resetModules()` re-runs the mock factory, and every case reads these
const sdk = vi.hoisted(() => ({
	init: vi.fn(),
	setTag: vi.fn(),
	captureException: vi.fn(),
}));
vi.mock("@sentry/react", () => sdk);

const DSN = "https://key@example.invalid/1";
type SentryModule = typeof import("./sentry");
const UNHANDLED_ERROR = { mechanism: { handled: false, type: "onerror" } };
const UNHANDLED_REJECTION = {
	mechanism: { handled: false, type: "onunhandledrejection" },
};

/** A fresh copy of the module: its state (queue, SDK) lives at module level. */
async function freshSentry(): Promise<SentryModule> {
	vi.resetModules();
	return import("./sentry");
}

/** Lets the SDK import and the callback after it run. */
async function settle(): Promise<void> {
	await vi.dynamicImportSettled();
	await vi.advanceTimersByTimeAsync(0);
}

function stubReadyState(state: DocumentReadyState): void {
	vi.spyOn(document, "readyState", "get").mockReturnValue(state);
}

/** The window `load` event, then the start delay: the moment the SDK is asked for. */
async function loadAndWait(sentry: SentryModule): Promise<void> {
	window.dispatchEvent(new Event("load"));
	await vi.advanceTimersByTimeAsync(sentry.SDK_START_DELAY_MS);
	await settle();
}

function rejection(reason: unknown): Event {
	return Object.assign(new Event("unhandledrejection"), { reason });
}

/** Keeps Vitest from treating a test's own `error` event as an uncaught error of the run. */
const swallow = (): void => {};

beforeEach(() => {
	vi.useFakeTimers();
	for (const spy of Object.values(sdk)) spy.mockReset();
	window.addEventListener("error", swallow);
});

afterEach(() => {
	window.removeEventListener("error", swallow);
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	vi.doUnmock("./errorSdk");
});

describe("initSentry without a DSN (local dev, forks)", () => {
	it("starts nothing, and captureException does nothing", async () => {
		vi.stubEnv("VITE_SENTRY_DSN", "");
		const sentry = await freshSentry();

		expect(() => sentry.initSentry()).not.toThrow();
		sentry.captureException(new Error("x"));
		await loadAndWait(sentry);
		await vi.advanceTimersByTimeAsync(sentry.SDK_LOAD_DEADLINE_MS);
		await settle();

		expect(sdk.init).not.toHaveBeenCalled();
		expect(sdk.captureException).not.toHaveBeenCalled();
	});
});

describe("initSentry with a DSN: when the SDK starts", () => {
	beforeEach(() => {
		vi.stubEnv("VITE_SENTRY_DSN", DSN);
	});

	it("waits for load plus the delay, then starts once with the scrubber and no default PII", async () => {
		stubReadyState("loading");
		const sentry = await freshSentry();
		sentry.initSentry();
		await settle();
		expect(sdk.init).not.toHaveBeenCalled();

		window.dispatchEvent(new Event("load"));
		await vi.advanceTimersByTimeAsync(sentry.SDK_START_DELAY_MS - 1);
		await settle();
		expect(sdk.init).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);
		await settle();
		expect(sdk.init).toHaveBeenCalledTimes(1);
		const options = sdk.init.mock.calls[0][0];
		expect(options.dsn).toBe(DSN);
		// Sentry 11 collects all of these unless told not to; Privacy promises no IP and no cookies
		expect(options.dataCollection).toEqual({
			userInfo: false,
			cookies: false,
			httpHeaders: { request: { allow: ["User-Agent"] }, response: false },
			httpBodies: [],
			urlQueryParams: false,
		});
		// The copy of the scrubber that this fresh module graph uses
		const { scrubEvent } = await import("./sentryScrub");
		expect(options.beforeSend).toBe(scrubEvent);
		expect(options.denyUrls).toEqual(
			expect.arrayContaining([/^chrome-extension:\/\//]),
		);
		expect(sdk.setTag).toHaveBeenCalledWith("service", "adtell-frontend");

		await vi.advanceTimersByTimeAsync(sentry.SDK_LOAD_DEADLINE_MS);
		await settle();
		expect(sdk.init).toHaveBeenCalledTimes(1);
	});

	it("counts the delay from now when the page has already loaded", async () => {
		stubReadyState("complete");
		const sentry = await freshSentry();
		sentry.initSentry();

		await vi.advanceTimersByTimeAsync(sentry.SDK_START_DELAY_MS - 1);
		await settle();
		expect(sdk.init).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);
		await settle();
		expect(sdk.init).toHaveBeenCalledTimes(1);
	});

	it("starts at the deadline when load never comes, and a later load does not start it again", async () => {
		stubReadyState("loading");
		const sentry = await freshSentry();
		sentry.initSentry();

		await vi.advanceTimersByTimeAsync(sentry.SDK_LOAD_DEADLINE_MS);
		await settle();
		expect(sdk.init).toHaveBeenCalledTimes(1);

		await loadAndWait(sentry);
		expect(sdk.init).toHaveBeenCalledTimes(1);
	});
});

describe("errors before the SDK is ready", () => {
	beforeEach(() => {
		vi.stubEnv("VITE_SENTRY_DSN", DSN);
		stubReadyState("loading");
	});

	it("sends reported errors in order once ready, then straight away", async () => {
		const sentry = await freshSentry();
		sentry.initSentry();
		const first = new Error("first");
		const second = new Error("second");
		sentry.captureException(first, { extra: { where: "a" } });
		sentry.captureException(second);
		expect(sdk.captureException).not.toHaveBeenCalled();

		await loadAndWait(sentry);
		expect(sdk.captureException.mock.calls).toEqual([
			[first, { extra: { where: "a" } }],
			[second, undefined],
		]);
		expect(sdk.init.mock.invocationCallOrder[0]).toBeLessThan(
			sdk.captureException.mock.invocationCallOrder[0],
		);

		const later = new Error("later");
		sentry.captureException(later);
		expect(sdk.captureException).toHaveBeenLastCalledWith(later, undefined);
	});

	it("keeps only the first MAX_QUEUED_ERRORS", async () => {
		const sentry = await freshSentry();
		sentry.initSentry();
		const errors = Array.from(
			{ length: sentry.MAX_QUEUED_ERRORS + 5 },
			(_, i) => new Error(`e${i}`),
		);
		for (const error of errors) sentry.captureException(error);

		await loadAndWait(sentry);
		expect(sdk.captureException.mock.calls.map(([error]) => error)).toEqual(
			errors.slice(0, sentry.MAX_QUEUED_ERRORS),
		);
	});

	it("queues uncaught errors and rejections as unhandled, and leaves later ones to the SDK", async () => {
		const sentry = await freshSentry();
		sentry.initSentry();
		const thrown = new Error("thrown");
		window.dispatchEvent(new ErrorEvent("error", { error: thrown }));
		// Some browsers give only a message, for example for a cross-origin script
		window.dispatchEvent(new ErrorEvent("error", { message: "Script error." }));
		window.dispatchEvent(rejection("no reason object"));

		await loadAndWait(sentry);
		expect(sdk.captureException.mock.calls).toEqual([
			[thrown, UNHANDLED_ERROR],
			["Script error.", UNHANDLED_ERROR],
			["no reason object", UNHANDLED_REJECTION],
		]);

		// From here the SDK's own handlers report these; ours must be gone, or it is sent twice
		window.dispatchEvent(new ErrorEvent("error", { error: new Error("late") }));
		window.dispatchEvent(rejection("late"));
		expect(sdk.captureException).toHaveBeenCalledTimes(3);
	});

	it("ignores resource load errors, which do not bubble to window", async () => {
		const sentry = await freshSentry();
		sentry.initSentry();
		const img = document.createElement("img");
		document.body.append(img);
		img.dispatchEvent(new Event("error"));
		img.remove();

		await loadAndWait(sentry);
		expect(sdk.captureException).not.toHaveBeenCalled();
	});
});

describe("when the SDK cannot start", () => {
	let warn: ReturnType<typeof vi.spyOn>;
	let added: ReturnType<typeof vi.spyOn>;
	let removed: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		vi.stubEnv("VITE_SENTRY_DSN", DSN);
		stubReadyState("loading");
		warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		added = vi.spyOn(window, "addEventListener");
		removed = vi.spyOn(window, "removeEventListener");
	});

	afterEach(() => {
		// Only the development build says why; Terser drops the call in production
		expect(warn).toHaveBeenCalledWith(
			"[sentry] init skipped:",
			expect.any(Error),
		);
	});

	async function expectSilentlyOff(sentry: SentryModule): Promise<void> {
		// With reporting off a listener left behind would send nothing, so only this shows it is gone
		for (const type of ["error", "unhandledrejection"]) {
			const listener = added.mock.calls.find(
				(call: unknown[]) => call[0] === type,
			)?.[1];
			expect(listener).toBeTypeOf("function");
			expect(removed).toHaveBeenCalledWith(type, listener);
		}
		sdk.captureException.mockClear();
		sentry.captureException(new Error("after failure"));
		window.dispatchEvent(new ErrorEvent("error", { error: new Error("late") }));
		window.dispatchEvent(rejection("late"));
		await loadAndWait(sentry);
		await vi.advanceTimersByTimeAsync(sentry.SDK_LOAD_DEADLINE_MS);
		await settle();
		expect(sdk.captureException).not.toHaveBeenCalled();
	}

	it("a failed chunk download is not an unhandled rejection, removes its listeners and queues nothing after it", async () => {
		vi.doMock("./errorSdk", () => {
			throw new Error("chunk failed to load");
		});
		const rejections: unknown[] = [];
		const onRejection = (reason: unknown): void => {
			rejections.push(reason);
		};
		process.on("unhandledRejection", onRejection);
		onTestFinished(() => {
			process.off("unhandledRejection", onRejection);
		});
		const sentry = await freshSentry();
		sentry.initSentry();
		sentry.captureException(new Error("queued"));

		await loadAndWait(sentry);
		await expectSilentlyOff(sentry);
		expect(rejections).toEqual([]);
		expect(sdk.init).not.toHaveBeenCalled();
	});

	it("an init that throws turns reporting off quietly, removes its listeners and drops the queue", async () => {
		sdk.init.mockImplementation(() => {
			throw new Error("init failed");
		});
		const sentry = await freshSentry();
		sentry.initSentry();
		sentry.captureException(new Error("queued"));

		await loadAndWait(sentry);
		expect(sdk.captureException).not.toHaveBeenCalled();
		await expectSilentlyOff(sentry);

		// The app calls initSentry once; a second start is the only way to see what is still queued:
		// "queued" if the queue was kept, "after failure" if errors were still queued while off
		sdk.init.mockReset();
		sentry.initSentry();
		await loadAndWait(sentry);
		expect(sdk.init).toHaveBeenCalledOnce();
		expect(sdk.captureException).not.toHaveBeenCalled();
	});
});
