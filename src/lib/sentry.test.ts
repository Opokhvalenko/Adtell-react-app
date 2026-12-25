import * as Sentry from "@sentry/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initSentry } from "./sentry";
import { scrubEvent } from "./sentryScrub";

vi.mock("@sentry/react", () => ({
	init: vi.fn(),
	setTag: vi.fn(),
	captureException: vi.fn(),
	ErrorBoundary: () => null,
	withProfiler: vi.fn(),
}));

beforeEach(() => {
	vi.mocked(Sentry.init).mockClear();
});

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("initSentry", () => {
	it("does nothing without a DSN (local dev, forks)", () => {
		vi.stubEnv("VITE_SENTRY_DSN", "");

		expect(() => initSentry()).not.toThrow();
		expect(Sentry.init).not.toHaveBeenCalled();
	});

	it("starts Sentry with the scrubber and no default PII when a DSN is set", () => {
		vi.stubEnv("VITE_SENTRY_DSN", "https://key@example.invalid/1");

		initSentry();

		expect(Sentry.init).toHaveBeenCalledTimes(1);
		const options = vi.mocked(Sentry.init).mock.calls[0][0];
		expect(options?.dsn).toBe("https://key@example.invalid/1");
		// Sentry 11 collects all of these unless told not to; Privacy promises no IP and no cookies
		expect(options?.dataCollection).toEqual({
			userInfo: false,
			cookies: false,
			httpHeaders: { request: { allow: ["User-Agent"] }, response: false },
			httpBodies: [],
			urlQueryParams: false,
		});
		expect(options?.beforeSend).toBe(scrubEvent);
		expect(options?.denyUrls).toEqual(
			expect.arrayContaining([/^chrome-extension:\/\//]),
		);
	});
});
