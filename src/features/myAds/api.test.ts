import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import {
	BAD_SHAPE,
	deleteAd,
	fetchAdPreview,
	fetchMyAds,
	isAdGone,
	MY_ADS_URL,
	MyAdsRequestError,
	myAdsErrorMessage,
	setAdActive,
} from "./api";
import { MY_ADS_ERROR_TEXT } from "./myAdsText";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

const mockFetch = vi.fn<typeof fetch>();

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

/** A stored creative image: the BE's `/api/creative-images/<uuid v4>`. */
const IMAGE_URL = "/api/creative-images/3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b";
const KEY = IMAGE_URL.slice("/api/creative-images/".length);

/** The full BE item: the page keeps only what it reads. */
const SERVED = {
	id: "65a1b2c3d4e5f60718293a4b",
	name: "Реклама 🚀 зимова",
	sizes: ["300x250"],
	adType: "banner",
	geo: [],
	minCpm: null,
	maxCpm: 2.5,
	frequencyPerDay: null,
	active: true,
	creativeId: "65a1b2c3d4e5f60718293a4c",
	createdAt: "2026-12-14T06:27:00.000Z",
	preview: { kind: "image", url: IMAGE_URL },
};
const AD = {
	id: SERVED.id,
	name: SERVED.name,
	sizes: SERVED.sizes,
	active: SERVED.active,
	createdAt: SERVED.createdAt,
	preview: SERVED.preview,
	terms: { cpm: 2.5, geo: [], dailyCap: null },
};

async function statusOf(promise: Promise<unknown>): Promise<number> {
	const error = await promise.then(
		() => null,
		(e: unknown) => e,
	);
	expect(error).toBeInstanceOf(MyAdsRequestError);
	return error instanceof MyAdsRequestError ? error.status : -1;
}

beforeEach(() => {
	mockFetch.mockReset();
	vi.mocked(reportError).mockReset();
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("fetchMyAds", () => {
	it("asks for the account's ads with the session cookies and keeps the served order", async () => {
		const older = { ...SERVED, id: "b", name: "Older" };
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, { items: [SERVED, older] }));

		const { ads } = await fetchMyAds();

		expect(ads).toEqual([AD, { ...AD, id: "b", name: "Older" }]);
		expect(mockFetch).toHaveBeenCalledWith(MY_ADS_URL, {
			credentials: "include",
		});
		expect(MY_ADS_URL).toBe("/api/adserver/line-items");
	});

	it.each([
		["the number of the answer", 20, 20],
		["missing", undefined, null],
		["zero", 0, null],
		["not whole", 2.5, null],
		["text", "20", null],
	])("the limit: %s", async (_, limit, expected) => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, { items: [SERVED], limit }));
		expect((await fetchMyAds()).limit).toBe(expected);
	});

	it("names no limit when an ad was skipped: the places in use cannot be counted", async () => {
		mockFetch.mockResolvedValueOnce(
			json(HTTP_OK, { items: [SERVED, null], limit: 20 }),
		);
		expect(await fetchMyAds()).toEqual({ ads: [AD], limit: null });
	});

	it.each([
		["the higher price wins", { minCpm: 1, maxCpm: 3 }, { cpm: 3 }],
		["only the lower price", { minCpm: 1.5, maxCpm: null }, { cpm: 1.5 }],
		["a price of 0 is a price", { minCpm: 1, maxCpm: 0 }, { cpm: 0 }],
		["no price", { minCpm: null, maxCpm: null }, { cpm: null }],
		["a cap", { frequencyPerDay: 3 }, { dailyCap: 3 }],
		["a cap of 0 is no cap", { frequencyPerDay: 0 }, { dailyCap: null }],
		["countries", { geo: ["UA", "PL"] }, { geo: ["UA", "PL"] }],
	])("terms: %s", async (_, served, expected) => {
		mockFetch.mockResolvedValueOnce(
			json(HTTP_OK, { items: [{ ...SERVED, ...served }] }),
		);
		const { ads } = await fetchMyAds();
		expect(ads[0].terms).toEqual({ ...AD.terms, ...expected });
	});

	it.each([
		["geo is missing", { geo: undefined }],
		["geo is not a list", { geo: "UA" }],
		["a country is not text", { geo: ["UA", 7] }],
		["a price is text", { maxCpm: "2.5" }],
		["a price is negative", { minCpm: -1 }],
		["the cap is missing", { frequencyPerDay: undefined }],
	])("%s: the ad stays, with no terms at all", async (_, served) => {
		mockFetch.mockResolvedValueOnce(
			json(HTTP_OK, { items: [{ ...SERVED, ...served }] }),
		);
		const { terms: _terms, ...withoutTerms } = AD;
		expect((await fetchMyAds()).ads).toEqual([withoutTerms]);
	});

	it("an empty list is a list, not an error", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, { items: [] }));
		expect(await fetchMyAds()).toEqual({ ads: [], limit: null });
		expect(reportError).not.toHaveBeenCalled();
	});

	it("skips an item of the wrong shape and reports only the count, never the name", async () => {
		const broken = [
			{ ...SERVED, id: 7 },
			{ ...SERVED, active: "yes" },
			{ ...SERVED, sizes: [300] },
			{ ...SERVED, createdAt: undefined },
			{ ...SERVED, name: null },
			null,
		];
		mockFetch.mockResolvedValueOnce(
			json(HTTP_OK, { items: [SERVED, ...broken] }),
		);

		expect(await fetchMyAds()).toEqual({ ads: [AD], limit: null });
		expect(reportError).toHaveBeenCalledTimes(1);
		const [, extra] = vi.mocked(reportError).mock.calls[0];
		expect(extra).toEqual({ where: "fetchMyAds", skipped: broken.length });
		expect(JSON.stringify(vi.mocked(reportError).mock.calls)).not.toContain(
			SERVED.name,
		);
	});

	it.each([
		["an array", []],
		["no items", {}],
		["items not an array", { items: "x" }],
		["null", null],
	])("an answer that is %s is a shape error (status 0)", async (_, body) => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, body));
		expect(await statusOf(fetchMyAds())).toBe(BAD_SHAPE);
		// Reported once, without the answer itself
		expect(reportError).toHaveBeenCalledTimes(1);
		expect(vi.mocked(reportError).mock.calls[0][1]).toEqual({
			where: "fetchMyAds",
		});
	});

	it("a body that is not JSON is a shape error", async () => {
		mockFetch.mockResolvedValueOnce(new Response("<html>", { status: 200 }));
		expect(await statusOf(fetchMyAds())).toBe(BAD_SHAPE);
	});

	it("a failed answer carries its status", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_SERVER_ERROR, {}));
		expect(await statusOf(fetchMyAds())).toBe(HTTP_SERVER_ERROR);
	});

	it("401 after the one refresh is a 401", async () => {
		mockFetch
			.mockResolvedValueOnce(json(HTTP_UNAUTHORIZED, {}))
			.mockResolvedValueOnce(json(HTTP_UNAUTHORIZED, {}));
		expect(await statusOf(fetchMyAds())).toBe(HTTP_UNAUTHORIZED);
		expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
			MY_ADS_URL,
			"/api/auth/refresh",
		]);
	});
});

describe("fetchAdPreview", () => {
	const ANSWER = { html: "<b>Sale</b>", w: 300, h: 250 };

	it("asks for the ad's own preview and returns only markup and size", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, { ...ANSWER, more: 1 }));
		await expect(fetchAdPreview("a/1")).resolves.toEqual(ANSWER);
		expect(mockFetch.mock.calls[0][0]).toBe(`${MY_ADS_URL}/a%2F1/preview`);
	});

	it.each([
		["404", json(HTTP_NOT_FOUND, {}), HTTP_NOT_FOUND],
		["429", json(HTTP_TOO_MANY, {}), HTTP_TOO_MANY],
		["not JSON", new Response("<b>Sale</b>"), BAD_SHAPE],
		[
			"a side that is not whole",
			json(HTTP_OK, { ...ANSWER, w: 1.5 }),
			BAD_SHAPE,
		],
	])("%s is an error with its status", async (_case, res, status) => {
		mockFetch.mockResolvedValueOnce(res);
		await expect(fetchAdPreview("a1")).rejects.toMatchObject({ status });
	});
});

describe("fetchMyAds: preview", () => {
	async function previewOf(preview: unknown): Promise<unknown> {
		mockFetch.mockResolvedValueOnce(
			json(HTTP_OK, { items: [{ ...SERVED, preview }] }),
		);
		const { ads } = await fetchMyAds();
		// A bad preview never drops the ad or counts as a bad shape
		expect(ads).toHaveLength(1);
		expect(reportError).not.toHaveBeenCalled();
		return ads[0].preview;
	}

	it("keeps an image on this site's creative route, url as given (no API_BASE)", async () => {
		expect(await previewOf({ kind: "image", url: IMAGE_URL })).toEqual({
			kind: "image",
			url: IMAGE_URL,
		});
	});

	it("keeps html and none; the html kind carries no markup", async () => {
		expect(
			await previewOf({ kind: "html", html: "<script>x()</script>" }),
		).toEqual({ kind: "html" });
		expect(await previewOf({ kind: "none" })).toEqual({ kind: "none" });
	});

	it.each([
		["an absolute url", `https://evil.example${IMAGE_URL}`],
		["a protocol-relative url", `//evil.example${IMAGE_URL}`],
		["javascript:", "javascript:alert(1)"],
		["a path out of the route", "/api/creative-images/../x"],
		["another route", `/api/other/${KEY}`],
		["upper-case hex", `/api/creative-images/${KEY.toUpperCase()}`],
		["a v1 uuid", "/api/creative-images/3f2b8c1e-9a4d-1e7f-8b6a-1c2d3e4f5a6b"],
		[
			"a wrong variant",
			"/api/creative-images/3f2b8c1e-9a4d-4e7f-7b6a-1c2d3e4f5a6b",
		],
		["36 dashes", `/api/creative-images/${"-".repeat(36)}`],
		["a trailing slash", `${IMAGE_URL}/`],
		["a query", `${IMAGE_URL}?x=1`],
		["a line break after it", `${IMAGE_URL}\n`],
		["no url", undefined],
		["a non-string url", 42],
	])("an image with %s shows no preview", async (_, url) => {
		expect(await previewOf({ kind: "image", url })).toEqual({ kind: "none" });
	});

	it.each([
		["missing", undefined],
		["null", null],
		["a string", "image"],
		["an array", [{ kind: "html" }]],
		["a number", 1],
		["an unknown kind", { kind: "video", url: IMAGE_URL }],
	])("a preview that is %s shows no preview", async (_, preview) => {
		expect(await previewOf(preview)).toEqual({ kind: "none" });
	});
});

describe("setAdActive", () => {
	it("sends PATCH {active} to the ad's own url and returns the ad as the server has it", async () => {
		mockFetch.mockResolvedValueOnce(
			json(HTTP_OK, { ...SERVED, active: false }),
		);

		expect(await setAdActive(SERVED.id, false)).toEqual({
			...AD,
			active: false,
		});

		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe(`${MY_ADS_URL}/${SERVED.id}`);
		expect(init).toMatchObject({
			method: "PATCH",
			credentials: "include",
			body: JSON.stringify({ active: false }),
		});
		expect(new Headers(init?.headers).get("content-type")).toBe(
			"application/json",
		);
	});

	it("an answer without a readable preview leaves preview out (the list keeps its own)", async () => {
		mockFetch.mockResolvedValueOnce(
			json(HTTP_OK, { ...SERVED, preview: { kind: "image", url: "/x.png" } }),
		);
		const ad = await setAdActive(SERVED.id, false);
		expect(ad).not.toBeNull();
		expect(ad).not.toHaveProperty("preview");
	});

	it("an id is encoded, so it cannot change the path", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, SERVED));
		await setAdActive("../x?y", true);
		expect(mockFetch.mock.calls[0][0]).toBe(`${MY_ADS_URL}/..%2Fx%3Fy`);
	});

	it("an unreadable success answer gives null (the list is reloaded instead)", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, { ok: true }));
		expect(await setAdActive(SERVED.id, true)).toBeNull();
	});

	it.each([HTTP_BAD_REQUEST, HTTP_NOT_FOUND, HTTP_TOO_MANY, HTTP_SERVER_ERROR])(
		"%i is an error with that status",
		async (status) => {
			mockFetch.mockResolvedValueOnce(json(status, {}));
			expect(await statusOf(setAdActive(SERVED.id, true))).toBe(status);
		},
	);

	it("a network error rejects (the page shows its own text)", async () => {
		mockFetch.mockRejectedValueOnce(new TypeError("Failed to fetch"));
		await expect(setAdActive(SERVED.id, true)).rejects.toThrow(TypeError);
	});
});

describe("deleteAd", () => {
	it("sends DELETE to the ad's own url", async () => {
		mockFetch.mockResolvedValueOnce(
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		await expect(deleteAd(SERVED.id)).resolves.toBeUndefined();
		expect(mockFetch).toHaveBeenCalledWith(`${MY_ADS_URL}/${SERVED.id}`, {
			method: "DELETE",
			credentials: "include",
		});
	});

	it("404 counts as done: the ad is already gone", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_NOT_FOUND, {}));
		await expect(deleteAd(SERVED.id)).resolves.toBeUndefined();
	});

	it.each([HTTP_UNAUTHORIZED, HTTP_TOO_MANY, HTTP_SERVER_ERROR])(
		"%i is an error",
		async (status) => {
			mockFetch.mockResolvedValue(json(status, {}));
			expect(await statusOf(deleteAd(SERVED.id))).toBe(status);
		},
	);
});

describe("myAdsErrorMessage", () => {
	const err = (status: number) => new MyAdsRequestError(status);

	it.each([
		["load", HTTP_UNAUTHORIZED, MY_ADS_ERROR_TEXT.session],
		["update", HTTP_UNAUTHORIZED, MY_ADS_ERROR_TEXT.session],
		["delete", HTTP_UNAUTHORIZED, MY_ADS_ERROR_TEXT.session],
		["load", HTTP_TOO_MANY, MY_ADS_ERROR_TEXT.busy],
		["update", HTTP_TOO_MANY, MY_ADS_ERROR_TEXT.busy],
		["delete", HTTP_TOO_MANY, MY_ADS_ERROR_TEXT.busy],
		["update", HTTP_NOT_FOUND, MY_ADS_ERROR_TEXT.gone],
		["load", HTTP_SERVER_ERROR, MY_ADS_ERROR_TEXT.loadFailed],
		["load", BAD_SHAPE, MY_ADS_ERROR_TEXT.loadFailed],
		["update", HTTP_BAD_REQUEST, MY_ADS_ERROR_TEXT.updateFailed],
		["update", HTTP_SERVER_ERROR, MY_ADS_ERROR_TEXT.updateFailed],
		["delete", HTTP_SERVER_ERROR, MY_ADS_ERROR_TEXT.deleteFailed],
	] as const)("%s + %i → its own text", (action, status, text) => {
		expect(myAdsErrorMessage(err(status), action)).toBe(text);
	});

	it("a network error (not a request error) gets the generic text", () => {
		expect(myAdsErrorMessage(new TypeError("x"), "load")).toBe(
			MY_ADS_ERROR_TEXT.loadFailed,
		);
	});

	it("tells a gone ad from other errors", () => {
		expect(isAdGone(err(HTTP_NOT_FOUND))).toBe(true);
		expect(isAdGone(err(HTTP_SERVER_ERROR))).toBe(false);
	});
});
