import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANALYTICS_SAVED_VIEWS } from "@/config/analytics";
import { reportError } from "@/reporting/errors";
import {
	BAD_SHAPE,
	createSavedView,
	deleteSavedView,
	fetchSavedViews,
	type SavedViewInput,
	SavedViewsRequestError,
	savedViewsErrorMessage,
	toSavedView,
	updateSavedView,
} from "./savedViewsApi";
import { SAVED_VIEWS_ERROR_TEXT } from "./savedViewsText";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;

const mockFetch = vi.fn<typeof fetch>();

function json(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

const STAMPS = {
	createdAt: "2026-12-15T08:00:00.000Z",
	updatedAt: "2026-12-15T08:00:00.000Z",
};
/** Sample records from the plan (§3). */
const S1 = {
	id: "v1",
	name: "Daily wins",
	groupBy: ["day"],
	metrics: ["wins"],
	...STAMPS,
};
const S2 = {
	id: "v2",
	name: "Wins by adapter",
	groupBy: ["adapter", "event"],
	metrics: ["cpmAvg", "count"],
	...STAMPS,
};
const S3 = {
	id: "v3",
	name: "Огляд за день",
	groupBy: ["day", "event"],
	metrics: [],
	...STAMPS,
};
const S7 = {
	id: "v7",
	name: "Old",
	groupBy: ["geo"],
	metrics: ["ctr"],
	...STAMPS,
};
const S8 = { id: "v8", name: "Broken", groupBy: "day", ...STAMPS };
const S9 = { id: "", name: "No id", groupBy: ["day"], metrics: [], ...STAMPS };

const INPUT: SavedViewInput = {
	name: "Wins by adapter",
	groupBy: ["adapter", "event"],
	metrics: ["cpmAvg", "count"],
};
const CANONICAL_BODY = JSON.stringify({
	name: "Wins by adapter",
	groupBy: ["event", "adapter"],
	metrics: ["count", "cpmAvg"],
});

async function errorOf(
	promise: Promise<unknown>,
): Promise<SavedViewsRequestError> {
	const error = await promise.then(
		() => null,
		(e: unknown) => e,
	);
	if (!(error instanceof SavedViewsRequestError)) {
		throw new Error("expected a SavedViewsRequestError");
	}
	return error;
}

beforeEach(() => {
	mockFetch.mockReset();
	vi.mocked(reportError).mockReset();
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("toSavedView", () => {
	it("keeps known keys once each, in canonical order", () => {
		expect(toSavedView(S2)).toEqual({
			id: "v2",
			name: "Wins by adapter",
			groupBy: ["event", "adapter"],
			metrics: ["count", "cpmAvg"],
		});
	});

	it("ignores items of the wrong type inside the key lists", () => {
		expect(
			toSavedView({
				...S1,
				groupBy: [5, null, "event"],
				metrics: [{}, "count"],
			}),
		).toEqual({
			id: "v1",
			name: "Daily wins",
			groupBy: ["event"],
			metrics: ["count"],
		});
	});

	it("groups a view of only unknown keys by day, with no metrics", () => {
		expect(toSavedView(S7)).toEqual({
			id: "v7",
			name: "Old",
			groupBy: ["day"],
			metrics: [],
		});
	});

	it.each([
		["groupBy not a list", S8],
		["empty id", S9],
		["no name", { ...S1, name: undefined }],
		["empty name", { ...S1, name: "" }],
		["metrics not a list", { ...S1, metrics: "wins" }],
		["a number id", { ...S1, id: 5 }],
		["a number name", { ...S1, name: 7 }],
		["not an object", "v1"],
		["null", null],
	])("drops an item with %s", (_label, item) => {
		expect(toSavedView(item)).toBeNull();
	});
});

describe("fetchSavedViews", () => {
	it("asks for the account's views with the session and keeps the server order", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, { items: [S1, S2, S3] }));
		const views = await fetchSavedViews();
		expect(mockFetch).toHaveBeenCalledWith(ANALYTICS_SAVED_VIEWS, {
			credentials: "include",
		});
		expect(views.map((v) => v.id)).toEqual(["v1", "v2", "v3"]);
		expect(reportError).not.toHaveBeenCalled();
	});

	it("reads an empty list", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, { items: [] }));
		expect(await fetchSavedViews()).toEqual([]);
	});

	it("skips bad items and a repeated id, and reports only the count", async () => {
		mockFetch.mockResolvedValueOnce(
			json(HTTP_OK, { items: [S1, S8, S9, { ...S1, name: "Copy" }, S3] }),
		);
		const views = await fetchSavedViews();
		expect(views.map((v) => v.name)).toEqual(["Daily wins", "Огляд за день"]);
		expect(reportError).toHaveBeenCalledTimes(1);
		expect(vi.mocked(reportError).mock.calls[0]?.[1]).toEqual({
			where: "fetchSavedViews",
			skipped: 3,
		});
		expect(JSON.stringify(vi.mocked(reportError).mock.calls)).not.toContain(
			"Broken",
		);
	});

	it.each([
		["a bare list", []],
		["no items", { views: [] }],
		["null", null],
	])("fails with BAD_SHAPE on %s", async (_label, body) => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, body));
		expect((await errorOf(fetchSavedViews())).status).toBe(BAD_SHAPE);
		expect(reportError).toHaveBeenCalledTimes(1);
	});

	it("fails with BAD_SHAPE on a body that is not JSON", async () => {
		mockFetch.mockResolvedValueOnce(
			new Response("<html>", { status: HTTP_OK }),
		);
		expect((await errorOf(fetchSavedViews())).status).toBe(BAD_SHAPE);
	});

	it.each([HTTP_UNAUTHORIZED, HTTP_TOO_MANY, HTTP_SERVER_ERROR])(
		"fails with the status %i",
		async (status) => {
			mockFetch.mockResolvedValue(
				json(status, { error: "x", statusCode: status }),
			);
			expect((await errorOf(fetchSavedViews())).status).toBe(status);
		},
	);
});

describe("createSavedView / updateSavedView", () => {
	it("POSTs the three fields with canonical keys", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_CREATED, S2));
		const view = await createSavedView(INPUT);
		expect(mockFetch).toHaveBeenCalledWith(ANALYTICS_SAVED_VIEWS, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: CANONICAL_BODY,
			credentials: "include",
		});
		expect(view?.id).toBe("v2");
	});

	it("PUTs to the view's own url, with the id encoded", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_OK, { ...S2, id: "a/b?c" }));
		await updateSavedView("a/b?c", INPUT);
		const [url, init] = mockFetch.mock.calls[0] ?? [];
		expect(url).toBe(`${ANALYTICS_SAVED_VIEWS}/a%2Fb%3Fc`);
		expect(init).toMatchObject({ method: "PUT", body: CANONICAL_BODY });
	});

	it("drops repeated keys from the body", async () => {
		mockFetch.mockResolvedValueOnce(json(HTTP_CREATED, S1));
		const loose: SavedViewInput = {
			name: "Daily wins",
			groupBy: ["day", "day"],
			metrics: ["wins", "wins"],
		};
		await createSavedView(loose);
		const body = mockFetch.mock.calls[0]?.[1]?.body;
		expect(body).toBe(
			JSON.stringify({
				name: "Daily wins",
				groupBy: ["day"],
				metrics: ["wins"],
			}),
		);
	});

	it("returns null when saved but the answer cannot be read", async () => {
		mockFetch.mockResolvedValueOnce(new Response("", { status: HTTP_CREATED }));
		expect(await createSavedView(INPUT)).toBeNull();
	});

	it.each([
		[
			"limit",
			{
				error:
					"Limit reached: at most 20 saved views per account. Delete one to add another.",
				statusCode: 409,
			},
			"limit",
		],
		[
			"name taken",
			{ error: "A saved view with this name already exists", statusCode: 409 },
			"nameTaken",
		],
		["unknown text", { error: "Something else", statusCode: 409 }, "nameTaken"],
		["no error field", { statusCode: 409 }, "nameTaken"],
		["a body that is not JSON", "not json", "nameTaken"],
	])("reads a 409 with %s", async (_label, body, kind) => {
		mockFetch.mockResolvedValueOnce(
			typeof body === "string"
				? new Response(body, { status: HTTP_CONFLICT })
				: json(HTTP_CONFLICT, body),
		);
		const error = await errorOf(createSavedView(INPUT));
		expect(error.status).toBe(HTTP_CONFLICT);
		expect(error.conflict).toBe(kind);
	});

	it.each([HTTP_BAD_REQUEST, HTTP_NOT_FOUND, HTTP_TOO_MANY, HTTP_SERVER_ERROR])(
		"fails with the status %i and no conflict kind",
		async (status) => {
			mockFetch.mockResolvedValueOnce(
				json(status, { error: "x", statusCode: status }),
			);
			const error = await errorOf(updateSavedView("v1", INPUT));
			expect(error.status).toBe(status);
			expect(error.conflict).toBeNull();
		},
	);
});

it("reads a 409 on PUT the same way as on POST", async () => {
	mockFetch.mockResolvedValueOnce(
		json(HTTP_CONFLICT, {
			error: "Limit reached: at most 20",
			statusCode: 409,
		}),
	);
	expect((await errorOf(updateSavedView("v1", INPUT))).conflict).toBe("limit");
});

describe("deleteSavedView", () => {
	it("sends DELETE with no body and no Content-Type", async () => {
		mockFetch.mockResolvedValueOnce(
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		await deleteSavedView("v1");
		expect(mockFetch).toHaveBeenCalledWith(`${ANALYTICS_SAVED_VIEWS}/v1`, {
			method: "DELETE",
			credentials: "include",
		});
	});

	it("counts 404 as done: the view is already gone", async () => {
		mockFetch.mockResolvedValueOnce(
			json(HTTP_NOT_FOUND, { error: "x", statusCode: 404 }),
		);
		await expect(deleteSavedView("v1")).resolves.toBeUndefined();
	});

	it.each([
		HTTP_BAD_REQUEST,
		HTTP_UNAUTHORIZED,
		HTTP_TOO_MANY,
		HTTP_SERVER_ERROR,
	])("fails with the status %i", async (status) => {
		mockFetch.mockResolvedValue(
			json(status, { error: "x", statusCode: status }),
		);
		expect((await errorOf(deleteSavedView("v1"))).status).toBe(status);
	});
});

describe("savedViewsErrorMessage", () => {
	const err = (status: number, conflict: "limit" | "nameTaken" | null = null) =>
		new SavedViewsRequestError(status, conflict);
	const T = SAVED_VIEWS_ERROR_TEXT;

	it.each([
		["load", err(HTTP_UNAUTHORIZED), T.session],
		["save", err(HTTP_TOO_MANY), T.busy],
		["load", err(HTTP_SERVER_ERROR), T.loadFailed],
		["load", err(BAD_SHAPE), T.loadFailed],
		["save", err(HTTP_BAD_REQUEST), T.notAccepted],
		["save", err(HTTP_NOT_FOUND), T.gone],
		["save", err(HTTP_CONFLICT, "limit"), T.limit],
		["save", err(HTTP_CONFLICT, "nameTaken"), T.nameTaken],
		["save", err(HTTP_SERVER_ERROR), T.saveFailed],
		["delete", err(HTTP_BAD_REQUEST), T.deleteFailed],
		["delete", err(HTTP_UNAUTHORIZED), T.session],
		["save", new TypeError("Failed to fetch"), T.saveFailed],
	] as const)("%s, %o → its own text", (action, error, text) => {
		expect(savedViewsErrorMessage(error, action)).toBe(text);
	});

	it.each([
		["Limit reached: secret-42", HTTP_CONFLICT],
		["secret-42", HTTP_CONFLICT],
		["secret-42", HTTP_BAD_REQUEST],
		["secret-42", HTTP_SERVER_ERROR],
	])("never shows the server's text (%s, %i)", async (text, status) => {
		mockFetch.mockResolvedValueOnce(
			json(status, { error: text, statusCode: status }),
		);
		const error = await errorOf(createSavedView(INPUT));
		expect(error.message).not.toContain("secret-42");
		expect(savedViewsErrorMessage(error, "save")).not.toContain("secret-42");
	});
});
