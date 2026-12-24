import { describe, expect, it } from "vitest";
import { MyAdsRequestError } from "@/features/myAds/api";
import { StatsRequestError } from "@/features/stats/api";
import { SavedViewsRequestError } from "@/features/stats/savedViewsApi";
import {
	HTTP_TOO_MANY,
	HTTP_UNAUTHORIZED,
	isSessionExpired,
	RequestError,
	retryUnlessClientError,
} from "./requestError";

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

describe("isSessionExpired", () => {
	it.each([
		["MyAdsRequestError", new MyAdsRequestError(HTTP_UNAUTHORIZED)],
		["StatsRequestError", new StatsRequestError(HTTP_UNAUTHORIZED)],
		["SavedViewsRequestError", new SavedViewsRequestError(HTTP_UNAUTHORIZED)],
		["RequestError", new RequestError(HTTP_UNAUTHORIZED, "Test")],
	])("a 401 %s is an expired session", (_, error) => {
		expect(isSessionExpired(error)).toBe(true);
	});

	it.each([0, 403, HTTP_TOO_MANY, 500])(
		"status %i is not an expired session",
		(status) => {
			expect(isSessionExpired(new StatsRequestError(status))).toBe(false);
		},
	);

	it("a network error is not an expired session", () => {
		expect(isSessionExpired(new TypeError("Failed to fetch"))).toBe(false);
	});
});
