import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANALYTICS_SAVED_VIEWS } from "@/config/analytics";
import { queryClient } from "@/lib/query";
import { useAuth } from "@/store/auth";
import { createFakeServer, jsonResponse } from "@/test/fakeServer";
import type { SavedView, SavedViewInput } from "./savedViewsApi";
import { SAVED_VIEWS_ERROR_TEXT } from "./savedViewsText";
import { savedViewsKey, useSavedViews } from "./useSavedViews";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_SERVER_ERROR = 500;

const USER_A = "user-a";
const USER_B = "user-b";
const OLD_LOCAL_KEY = "stats_views";
const LIST = ANALYTICS_SAVED_VIEWS;
const itemUrl = (id: string) => `${LIST}/${encodeURIComponent(id)}`;

const DAILY: SavedView = {
	id: "v1",
	name: "Daily wins",
	groupBy: ["day"],
	metrics: ["wins"],
};
const BY_ADAPTER: SavedView = {
	id: "v2",
	name: "Wins by adapter",
	groupBy: ["event", "adapter"],
	metrics: ["count", "cpmAvg"],
};
const CYRILLIC: SavedView = {
	id: "v3",
	name: "Огляд за день",
	groupBy: ["day", "event"],
	metrics: [],
};
const DEFAULT_VIEW: SavedView = {
	id: "v4",
	name: "Default",
	groupBy: ["day"],
	metrics: ["count"],
};
const ACCENTED: SavedView = {
	id: "v5",
	name: "\u00c9t\u00e9 a\u00a0b",
	groupBy: ["day"],
	metrics: [],
};

const NEW_INPUT: SavedViewInput = {
	name: "Fresh",
	groupBy: ["day", "adapter"],
	metrics: ["count"],
};

/** The one refresh `apiFetch` tries after a 401. */
const REFRESH = "/api/auth/refresh";

const server = createFakeServer();
const { sent, answer, expectSentOnce } = server;
const json = jsonResponse;

function wrapper({ children }: { children: ReactNode }) {
	return (
		<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
	);
}

async function renderLoaded(views: SavedView[]) {
	const hook = renderHook(() => useSavedViews(), { wrapper });
	await answer("GET", LIST, json(HTTP_OK, { items: views }));
	await waitFor(() => expect(hook.result.current.views).toEqual(views));
	return hook;
}

/** Runs an action inside act and hands back its promise, so the test can answer requests first. */
function press<T>(run: () => Promise<T>): Promise<T> {
	let promise: Promise<T> | undefined;
	act(() => {
		promise = run();
	});
	if (!promise) throw new Error("not pressed");
	return promise;
}

beforeEach(() => {
	server.reset();
	vi.stubGlobal("fetch", server.fetch);
	queryClient.clear();
	useAuth.setState({ isLoggedIn: true, isLoading: false, userId: USER_A });
});
afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe("useSavedViews: list", () => {
	it("asks for nothing until the account is known", () => {
		useAuth.setState({ userId: null });
		const { result } = renderHook(() => useSavedViews(), { wrapper });
		expect(result.current.query.isPending).toBe(true);
		expect(server.fetch).not.toHaveBeenCalled();
	});

	it("keeps the list in the server order under the account's own key", async () => {
		await renderLoaded([BY_ADAPTER, DAILY]);
		expect(queryClient.getQueryData(savedViewsKey(USER_A))).toEqual([
			BY_ADAPTER,
			DAILY,
		]);
	});

	it("drops the old browser views only after the account's list is read", async () => {
		localStorage.setItem(OLD_LOCAL_KEY, "[]");
		renderHook(() => useSavedViews(), { wrapper });
		expect(localStorage.getItem(OLD_LOCAL_KEY)).toBe("[]");
		await answer("GET", LIST, json(HTTP_OK, { items: [] }));
		await waitFor(() => expect(localStorage.getItem(OLD_LOCAL_KEY)).toBeNull());
	});

	it("a wrong-shape list is an error, asked once, and the old views stay", async () => {
		localStorage.setItem(OLD_LOCAL_KEY, "[]");
		renderHook(() => useSavedViews(), { wrapper });
		await answer("GET", LIST, json(HTTP_OK, []));
		// The cache, not the hook's result: a render reads only `data`, so a failure re-renders nothing
		await waitFor(() =>
			expect(queryClient.getQueryState(savedViewsKey(USER_A))?.status).toBe(
				"error",
			),
		);
		await expectSentOnce("GET", LIST);
		expect(localStorage.getItem(OLD_LOCAL_KEY)).toBe("[]");
	});

	it.each([
		["spaces around", "  daily WINS ", DAILY],
		["Cyrillic case", "ОГЛЯД ЗА ДЕНЬ", CYRILLIC],
		["empty field is Default", "   ", DEFAULT_VIEW],
		[
			"decomposed letters, plain space for NBSP",
			"E\u0301te\u0301 A B",
			ACCENTED,
		],
	])("finds a view by name: %s", async (_, raw, view) => {
		const { result } = await renderLoaded([
			DAILY,
			CYRILLIC,
			DEFAULT_VIEW,
			ACCENTED,
		]);
		expect(result.current.findByName(raw)).toEqual(view);
	});
});

describe("useSavedViews: save", () => {
	it("a new name: POST with the canonical body, the view added, the list asked again", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() => result.current.saveView(NEW_INPUT));
		await waitFor(() => expect(result.current.writing).toBe(true));
		await answer("POST", LIST, json(HTTP_CREATED, { id: "n1", ...NEW_INPUT }));
		expect(await saving).toEqual({ kind: "saved", updated: false, id: "n1" });
		expect(sent("POST", LIST)[0].body).toEqual(NEW_INPUT);
		expect(result.current.views?.map((v) => v.id)).toEqual(["v1", "n1"]);
		expect(result.current.writing).toBe(false);
		// The demo account may drop another view on a save: only the reload shows that
		await waitFor(() => expect(sent("GET", LIST)).toHaveLength(2));
		await answer(
			"GET",
			LIST,
			json(HTTP_OK, { items: [{ id: "n1", ...NEW_INPUT }] }),
		);
		await waitFor(() =>
			expect(result.current.views?.map((v) => v.id)).toEqual(["n1"]),
		);
	});

	it("a listed name in other case: PUT on that view, replaced in place", async () => {
		const { result } = await renderLoaded([DAILY, BY_ADAPTER]);
		const input = { ...NEW_INPUT, name: "DAILY WINS" };
		const saving = press(() => result.current.saveView(input));
		await answer(
			"PUT",
			itemUrl(DAILY.id),
			json(HTTP_OK, { id: DAILY.id, ...input }),
		);
		expect(await saving).toEqual({ kind: "saved", updated: true, id: "v1" });
		expect(sent("PUT", itemUrl(DAILY.id))[0].body).toEqual(input);
		expect(sent("POST", LIST)).toHaveLength(0);
		expect(result.current.views?.[0]).toEqual({ id: "v1", ...input });
	});

	it("20 views listed: a new name is still sent (the server decides)", async () => {
		const many = Array.from({ length: 20 }, (_, i) => ({
			...DAILY,
			id: `m${i}`,
			name: `View ${i}`,
		}));
		const { result } = await renderLoaded(many);
		void press(() => result.current.saveView(NEW_INPUT));
		await expectSentOnce("POST", LIST);
	});

	it("an unreadable 201: the reloaded list tells which view it was", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() => result.current.saveView(NEW_INPUT));
		await answer("POST", LIST, json(HTTP_CREATED, { nope: true }));
		await answer(
			"GET",
			LIST,
			json(HTTP_OK, { items: [DAILY, { id: "n9", ...NEW_INPUT }] }),
		);
		expect(await saving).toEqual({ kind: "saved", updated: false, id: "n9" });
	});

	it("an unreadable 200 on PUT: the view it was sent to, after a reload", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() =>
			result.current.saveView({ ...NEW_INPUT, name: DAILY.name }),
		);
		await answer("PUT", itemUrl(DAILY.id), json(HTTP_OK, "nope"));
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY] }));
		expect(await saving).toEqual({ kind: "saved", updated: true, id: "v1" });
		expect(sent("GET", LIST)).toHaveLength(2);
	});

	it("409 name taken and the reloaded list has it: says so", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() => result.current.saveView(NEW_INPUT));
		await answer("POST", LIST, json(HTTP_CONFLICT, { error: "Name taken" }));
		await answer(
			"GET",
			LIST,
			json(HTTP_OK, { items: [DAILY, { ...BY_ADAPTER, name: "fresh" }] }),
		);
		expect(await saving).toEqual({
			kind: "failed",
			message: SAVED_VIEWS_ERROR_TEXT.nameTaken,
		});
	});

	it("409 name taken but the reloaded list has no such name: the general text", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() => result.current.saveView(NEW_INPUT));
		await answer("POST", LIST, json(HTTP_CONFLICT, { error: "Name taken" }));
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY] }));
		expect(await saving).toEqual({
			kind: "failed",
			message: SAVED_VIEWS_ERROR_TEXT.saveFailed,
		});
	});

	it("409 limit: the limit text", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() => result.current.saveView(NEW_INPUT));
		await answer(
			"POST",
			LIST,
			json(HTTP_CONFLICT, { error: "Limit reached: 20 views" }),
		);
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY] }));
		expect(await saving).toEqual({
			kind: "failed",
			message: SAVED_VIEWS_ERROR_TEXT.limit,
		});
	});

	it("PUT on a view deleted elsewhere: the list is reloaded and says it is gone", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() =>
			result.current.saveView({ ...NEW_INPUT, name: DAILY.name }),
		);
		await answer("PUT", itemUrl(DAILY.id), json(HTTP_NOT_FOUND, {}));
		await answer("GET", LIST, json(HTTP_OK, { items: [] }));
		expect(await saving).toEqual({
			kind: "failed",
			message: SAVED_VIEWS_ERROR_TEXT.gone,
		});
		expect(result.current.views).toEqual([]);
	});

	it("401 after the refresh: the session text, with Sign in", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() => result.current.saveView(NEW_INPUT));
		await answer("POST", LIST, json(HTTP_UNAUTHORIZED, {}));
		await answer("POST", REFRESH, json(HTTP_UNAUTHORIZED, {}));
		expect(await saving).toEqual({
			kind: "failed",
			message: SAVED_VIEWS_ERROR_TEXT.session,
			signIn: true,
		});
	});

	it("400: not accepted, nothing asked again", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() => result.current.saveView(NEW_INPUT));
		await answer("POST", LIST, json(HTTP_BAD_REQUEST, { error: "bad" }));
		expect(await saving).toEqual({
			kind: "failed",
			message: SAVED_VIEWS_ERROR_TEXT.notAccepted,
		});
		await expectSentOnce("POST", LIST);
		expect(sent("GET", LIST)).toHaveLength(1);
	});

	it("a save answered after the account changed writes nothing into the new account", async () => {
		const { result } = await renderLoaded([DAILY]);
		const saving = press(() => result.current.saveView(NEW_INPUT));
		await waitFor(() => expect(sent("POST", LIST)).toHaveLength(1));
		act(() => useAuth.setState({ userId: USER_B }));
		await answer("GET", LIST, json(HTTP_OK, { items: [BY_ADAPTER] }));
		await waitFor(() => expect(result.current.views).toEqual([BY_ADAPTER]));
		await act(async () =>
			sent("POST", LIST)[0].resolve(
				json(HTTP_CREATED, { id: "n1", ...NEW_INPUT }),
			),
		);
		await saving;
		expect(queryClient.getQueryData(savedViewsKey(USER_B))).toEqual([
			BY_ADAPTER,
		]);
	});
});

describe("useSavedViews: one write at a time", () => {
	it("Save then Delete in the same tick: one request, the second press ignored", async () => {
		const { result } = await renderLoaded([DAILY]);
		let second: Promise<unknown> = Promise.resolve(null);
		act(() => {
			void result.current.saveView({ ...NEW_INPUT, name: DAILY.name });
			second = result.current.deleteView(DAILY.id);
		});
		expect(await second).toEqual({ kind: "ignored" });
		await expectSentOnce("PUT", itemUrl(DAILY.id));
		expect(sent("DELETE", itemUrl(DAILY.id))).toHaveLength(0);
	});
});

describe("useSavedViews: delete", () => {
	it("204: the view leaves the list and the list is asked again", async () => {
		const { result } = await renderLoaded([DAILY, BY_ADAPTER]);
		const deleting = press(() => result.current.deleteView(DAILY.id));
		await answer(
			"DELETE",
			itemUrl(DAILY.id),
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		expect(await deleting).toEqual({ kind: "deleted" });
		expect(result.current.views).toEqual([BY_ADAPTER]);
		await waitFor(() => expect(sent("GET", LIST)).toHaveLength(2));
	});

	it("404: already gone, so it is done", async () => {
		const { result } = await renderLoaded([DAILY]);
		const deleting = press(() => result.current.deleteView(DAILY.id));
		await answer("DELETE", itemUrl(DAILY.id), json(HTTP_NOT_FOUND, {}));
		expect(await deleting).toEqual({ kind: "deleted" });
		expect(result.current.views).toEqual([]);
	});

	it("401 after the refresh: the session text, with Sign in, the view stays", async () => {
		const { result } = await renderLoaded([DAILY]);
		const deleting = press(() => result.current.deleteView(DAILY.id));
		await answer("DELETE", itemUrl(DAILY.id), json(HTTP_UNAUTHORIZED, {}));
		await answer("POST", REFRESH, json(HTTP_UNAUTHORIZED, {}));
		expect(await deleting).toEqual({
			kind: "failed",
			message: SAVED_VIEWS_ERROR_TEXT.session,
			signIn: true,
		});
		expect(result.current.views).toEqual([DAILY]);
	});

	it("500: the delete text, the view stays", async () => {
		const { result } = await renderLoaded([DAILY]);
		const deleting = press(() => result.current.deleteView(DAILY.id));
		await answer("DELETE", itemUrl(DAILY.id), json(HTTP_SERVER_ERROR, {}));
		expect(await deleting).toEqual({
			kind: "failed",
			message: SAVED_VIEWS_ERROR_TEXT.deleteFailed,
		});
		expect(result.current.views).toEqual([DAILY]);
	});
});
