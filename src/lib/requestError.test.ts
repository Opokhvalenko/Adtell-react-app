import { describe, expect, it } from "vitest";
import { RequestError, retryUnlessClientError } from "./requestError";

describe("retryUnlessClientError", () => {
	it.each([
		// 0: the answer came in a shape the page cannot read; the same shape comes back on a retry
		[0, false],
		[399, true],
		[400, false],
		[404, false],
		[429, false],
		[499, false],
		[500, true],
		[503, true],
	])("status %i → retried: %s", (status, retried) => {
		expect(retryUnlessClientError(0, new RequestError(status, "Test"))).toBe(
			retried,
		);
	});

	it("retries a network error", () => {
		expect(retryUnlessClientError(0, new TypeError("Failed to fetch"))).toBe(
			true,
		);
	});

	it("stops after two retries, three attempts in all", () => {
		const error = new RequestError(503, "Test");
		expect(retryUnlessClientError(1, error)).toBe(true);
		expect(retryUnlessClientError(2, error)).toBe(false);
	});
});
