import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { queryClient } from "@/lib/query";
import { SESSION_HINT_KEY } from "@/lib/sessionHint";
import { useAuth } from "@/store/auth";
import { createFakeServer, jsonResponse } from "@/test/fakeServer";
import { MY_ADS_URL, MyAdsRequestError } from "./api";
import type { MyAd } from "./types";
import { myAdsKey, useMyAds } from "./useMyAds";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;

const USER_A = "user-a";
const USER_B = "user-b";

const AD_1: MyAd = {
	id: "a1",
	name: "Реклама 🚀 зимова",
	sizes: ["300x250"],
	active: true,
	createdAt: "2026-12-14T06:27:00.000Z",
	preview: {
		kind: "image",
		url: "/api/creative-images/3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b",
	},
};
const AD_2: MyAd = {
	id: "a2",
	name: "Phone banner",
	sizes: [],
	active: true,
	createdAt: "2026-12-13T18:02:00.000Z",
	preview: { kind: "html" },
};

const server = createFakeServer();
const { sent, answer, expectSentOnce } = server;
const json = jsonResponse;

function wrapper({ children }: { children: ReactNode }) {
	return (
		<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
	);
}

/** Catches at once: a rejection answered before the test looks at it is not "unhandled". */
function settle(promise: Promise<boolean>): Promise<unknown> {
	return promise.then(
		(ran) => (ran ? null : "ignored"),
		(e: unknown) => e,
	);
}

async function renderLoaded(ads: MyAd[]) {
	const hook = renderHook(() => useMyAds(), { wrapper });
	await answer("GET", MY_ADS_URL, json(HTTP_OK, { items: ads }));
	await waitFor(() => expect(hook.result.current.query.data?.ads).toEqual(ads));
	return hook;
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

describe("useMyAds", () => {
	it("asks for nothing until the account is known", () => {
		useAuth.setState({ userId: null });
		const { result } = renderHook(() => useMyAds(), { wrapper });
		expect(result.current.query.isPending).toBe(true);
		expect(server.fetch).not.toHaveBeenCalled();
	});

	it("keeps the list under the account's own key", async () => {
		await renderLoaded([AD_1]);
		expect(queryClient.getQueryData(myAdsKey(USER_A))).toEqual({
			ads: [AD_1],
			limit: null,
		});
	});

	it("a list loaded a moment ago (Stats reads it too) is asked for again", async () => {
		queryClient.setQueryData(myAdsKey(USER_A), { ads: [AD_1], limit: null });
		const { result } = await renderLoaded([AD_2, AD_1]);
		expect(result.current.query.data?.ads).toEqual([AD_2, AD_1]);
	});

	it("pause: one request for a double press, only that row waits, then the server's answer is shown", async () => {
		const { result } = await renderLoaded([AD_1, AD_2]);
		const url = `${MY_ADS_URL}/${AD_1.id}`;

		let first: Promise<unknown> = Promise.resolve(null);
		let second: Promise<unknown> = Promise.resolve(null);
		act(() => {
			first = settle(result.current.setActive(AD_1.id, false));
			second = settle(result.current.setActive(AD_1.id, false));
		});
		// The ignored press says so: the page must not read it as done
		expect(await second).toBe("ignored");

		await expectSentOnce("PATCH", url);
		await waitFor(() =>
			expect(result.current.toggling.has(AD_1.id)).toBe(true),
		);
		expect(result.current.toggling.has(AD_2.id)).toBe(false);
		// Nothing guessed while waiting
		expect(result.current.query.data?.ads[0].active).toBe(true);

		await answer("PATCH", url, json(HTTP_OK, { ...AD_1, active: false }));
		expect(await first).toBeNull();

		await waitFor(() =>
			expect(result.current.query.data?.ads).toEqual([
				{ ...AD_1, active: false },
				AD_2,
			]),
		);
		await waitFor(() => expect(result.current.toggling.size).toBe(0));
	});

	it("two rows paused at once each wait for their own answer", async () => {
		const { result } = await renderLoaded([AD_1, AD_2]);
		act(() => {
			void result.current.setActive(AD_1.id, false);
			void result.current.setActive(AD_2.id, false);
		});
		await waitFor(() => expect(result.current.toggling.size).toBe(2));

		await answer(
			"PATCH",
			`${MY_ADS_URL}/${AD_2.id}`,
			json(HTTP_OK, { ...AD_2, active: false }),
		);
		await waitFor(() =>
			expect(result.current.toggling.has(AD_2.id)).toBe(false),
		);
		expect(result.current.toggling.has(AD_1.id)).toBe(true);
		expect(result.current.query.data?.ads.map((a) => a.active)).toEqual([
			true,
			false,
		]);
	});

	it("an answer written while the list reloads is not lost: the list is asked again", async () => {
		const { result } = await renderLoaded([AD_1]);
		act(() => {
			void result.current.setActive(AD_1.id, false);
			void queryClient.invalidateQueries({ queryKey: myAdsKey(USER_A) });
		});
		await waitFor(() => expect(sent("GET", MY_ADS_URL)).toHaveLength(2));
		await waitFor(() =>
			expect(sent("PATCH", `${MY_ADS_URL}/${AD_1.id}`)).toHaveLength(1),
		);

		await answer(
			"PATCH",
			`${MY_ADS_URL}/${AD_1.id}`,
			json(HTTP_OK, { ...AD_1, active: false }),
		);
		await waitFor(() => expect(sent("GET", MY_ADS_URL)).toHaveLength(3));
	});

	it("a pause answer without a preview (older server) keeps the row's preview", async () => {
		const { result } = await renderLoaded([AD_1, AD_2]);
		act(() => {
			void result.current.setActive(AD_1.id, false);
		});
		const { preview: _, ...noPreview } = AD_1;
		await answer(
			"PATCH",
			`${MY_ADS_URL}/${AD_1.id}`,
			json(HTTP_OK, { ...noPreview, active: false }),
		);
		await waitFor(() =>
			expect(result.current.query.data?.ads).toEqual([
				{ ...AD_1, active: false },
				AD_2,
			]),
		);
	});

	it("a pause answer without a readable price keeps the terms the row shows, and the limit stays", async () => {
		const terms = { cpm: 2.4, geo: ["UA"], dailyCap: 3 };
		const served = {
			...AD_1,
			minCpm: null,
			maxCpm: terms.cpm,
			geo: terms.geo,
			frequencyPerDay: terms.dailyCap,
		};
		const hook = renderHook(() => useMyAds(), { wrapper });
		await answer(
			"GET",
			MY_ADS_URL,
			json(HTTP_OK, { items: [served], limit: 20 }),
		);
		await waitFor(() =>
			expect(hook.result.current.query.data?.ads[0].terms).toEqual(terms),
		);
		act(() => {
			void hook.result.current.setActive(AD_1.id, false);
		});
		await answer(
			"PATCH",
			`${MY_ADS_URL}/${AD_1.id}`,
			json(HTTP_OK, { ...AD_1, active: false }),
		);
		await waitFor(() =>
			expect(hook.result.current.query.data).toEqual({
				ads: [{ ...AD_1, active: false, terms }],
				limit: 20,
			}),
		);
	});

	it("a pause answer with a preview replaces the row's preview", async () => {
		const { result } = await renderLoaded([AD_1, AD_2]);
		act(() => {
			void result.current.setActive(AD_1.id, false);
		});
		await answer(
			"PATCH",
			`${MY_ADS_URL}/${AD_1.id}`,
			json(HTTP_OK, { ...AD_1, active: false, preview: { kind: "none" } }),
		);
		await waitFor(() =>
			expect(result.current.query.data?.ads[0]).toEqual({
				...AD_1,
				active: false,
				preview: { kind: "none" },
			}),
		);
	});

	it("pause of an ad deleted elsewhere (404) rejects and reloads the list", async () => {
		const { result } = await renderLoaded([AD_1, AD_2]);
		let done: Promise<unknown> = Promise.resolve(null);
		act(() => {
			done = settle(result.current.setActive(AD_1.id, false));
		});
		await answer("PATCH", `${MY_ADS_URL}/${AD_1.id}`, json(HTTP_NOT_FOUND, {}));
		expect(await done).toBeInstanceOf(MyAdsRequestError);

		await waitFor(() => expect(sent("GET", MY_ADS_URL)).toHaveLength(2));
		// Nothing guessed: the row goes only when the server's list says so
		expect(result.current.query.data?.ads).toEqual([AD_1, AD_2]);
		await answer("GET", MY_ADS_URL, json(HTTP_OK, { items: [AD_2] }));
		await waitFor(() => expect(result.current.query.data?.ads).toEqual([AD_2]));
	});

	it("a failed pause (500) rejects and leaves the row as it was", async () => {
		const { result } = await renderLoaded([AD_1]);
		let done: Promise<unknown> = Promise.resolve(null);
		act(() => {
			done = settle(result.current.setActive(AD_1.id, false));
		});
		await answer(
			"PATCH",
			`${MY_ADS_URL}/${AD_1.id}`,
			json(HTTP_SERVER_ERROR, {}),
		);
		expect(await done).toBeInstanceOf(MyAdsRequestError);
		expect(result.current.query.data?.ads).toEqual([AD_1]);
		expect(sent("GET", MY_ADS_URL)).toHaveLength(1);
	});

	it.each([
		["204", HTTP_NO_CONTENT],
		["404 (already gone)", HTTP_NOT_FOUND],
	])("delete answered %s takes the row away and reloads", async (_, status) => {
		const { result } = await renderLoaded([AD_1, AD_2]);
		const url = `${MY_ADS_URL}/${AD_1.id}`;
		let done: Promise<unknown> = Promise.resolve(null);
		act(() => {
			done = settle(result.current.deleteAd(AD_1.id));
			void result.current.deleteAd(AD_1.id);
		});
		await expectSentOnce("DELETE", url);
		await waitFor(() =>
			expect(result.current.deleting.has(AD_1.id)).toBe(true),
		);

		await answer(
			"DELETE",
			url,
			status === HTTP_NO_CONTENT
				? new Response(null, { status })
				: json(status, {}),
		);
		expect(await done).toBeNull();

		// Gone from the server's answer alone, before the reload comes back
		await waitFor(() => expect(result.current.query.data?.ads).toEqual([AD_2]));
		expect(sent("GET", MY_ADS_URL)).toHaveLength(2);
		await act(async () => {});
		expect(sent("GET", MY_ADS_URL)).toHaveLength(2);
	});

	it("a failed delete (500) rejects and the row stays", async () => {
		const { result } = await renderLoaded([AD_1]);
		let done: Promise<unknown> = Promise.resolve(null);
		act(() => {
			done = settle(result.current.deleteAd(AD_1.id));
		});
		await answer(
			"DELETE",
			`${MY_ADS_URL}/${AD_1.id}`,
			json(HTTP_SERVER_ERROR, {}),
		);
		expect(await done).toBeInstanceOf(MyAdsRequestError);
		expect(result.current.query.data?.ads).toEqual([AD_1]);
	});

	it("pause and delete of one row do not block each other", async () => {
		const { result } = await renderLoaded([AD_1]);
		act(() => {
			void result.current.setActive(AD_1.id, false);
			void result.current.deleteAd(AD_1.id);
		});
		await expectSentOnce("PATCH", `${MY_ADS_URL}/${AD_1.id}`);
		await expectSentOnce("DELETE", `${MY_ADS_URL}/${AD_1.id}`);
	});

	it("A signs out, B signs in on the same tab: B first sees loading, never A's ads", async () => {
		localStorage.setItem(SESSION_HINT_KEY, "1");
		const a = await renderLoaded([AD_1]);
		a.unmount();

		useAuth.getState().completeLogout();
		expect(queryClient.getQueryData(myAdsKey(USER_A))).toBeUndefined();

		const signIn = useAuth.getState().hydrate();
		await answer(
			"GET",
			"/api/auth/me",
			json(HTTP_OK, { id: USER_B, email: "b@example.com" }),
		);
		await act(() => signIn);

		const b = renderHook(() => useMyAds(), { wrapper });
		expect(b.result.current.query.data?.ads).toBeUndefined();
		expect(b.result.current.query.isPending).toBe(true);
		await answer("GET", MY_ADS_URL, json(HTTP_OK, { items: [AD_2] }));
		await waitFor(() =>
			expect(b.result.current.query.data?.ads).toEqual([AD_2]),
		);
	});

	it.each([
		["400", HTTP_BAD_REQUEST],
		["401 (session gone after the refresh)", HTTP_UNAUTHORIZED],
	])(
		"pause answered %s rejects with that status and the row stays",
		async (_, status) => {
			const { result } = await renderLoaded([AD_1]);
			let done: Promise<unknown> = Promise.resolve(null);
			act(() => {
				done = settle(result.current.setActive(AD_1.id, false));
			});
			await answer("PATCH", `${MY_ADS_URL}/${AD_1.id}`, json(status, {}));
			if (status === HTTP_UNAUTHORIZED) {
				await answer("POST", "/api/auth/refresh", json(status, {}));
			}
			const error = await done;
			expect(error).toBeInstanceOf(MyAdsRequestError);
			expect(error instanceof MyAdsRequestError && error.status).toBe(status);
			expect(result.current.query.data?.ads).toEqual([AD_1]);
		},
	);

	it("delete answered 401 rejects with 401 and the row stays", async () => {
		const { result } = await renderLoaded([AD_1]);
		let done: Promise<unknown> = Promise.resolve(null);
		act(() => {
			done = settle(result.current.deleteAd(AD_1.id));
		});
		await answer(
			"DELETE",
			`${MY_ADS_URL}/${AD_1.id}`,
			json(HTTP_UNAUTHORIZED, {}),
		);
		await answer("POST", "/api/auth/refresh", json(HTTP_UNAUTHORIZED, {}));
		const error = await done;
		expect(error instanceof MyAdsRequestError && error.status).toBe(
			HTTP_UNAUTHORIZED,
		);
		expect(result.current.query.data?.ads).toEqual([AD_1]);
	});

	it("Resume pressed while Pause of the same row is on its way sends nothing", async () => {
		const { result } = await renderLoaded([AD_1]);
		act(() => {
			void result.current.setActive(AD_1.id, false);
			void result.current.setActive(AD_1.id, true);
		});
		await expectSentOnce("PATCH", `${MY_ADS_URL}/${AD_1.id}`);
	});

	it("an answer of the wrong shape is shown at once, not asked again", async () => {
		const { result } = renderHook(() => useMyAds(), { wrapper });
		await answer("GET", MY_ADS_URL, json(HTTP_OK, { rows: [] }));
		await waitFor(() => expect(result.current.query.isError).toBe(true));
		expect(sent("GET", MY_ADS_URL)).toHaveLength(1);
	});

	describe("a request of A that outlives A's session", () => {
		async function switchToB() {
			localStorage.setItem(SESSION_HINT_KEY, "1");
			useAuth.getState().completeLogout();
			const signIn = useAuth.getState().hydrate();
			await answer(
				"GET",
				"/api/auth/me",
				json(HTTP_OK, { id: USER_B, email: "b@example.com" }),
			);
			await act(() => signIn);
		}

		it("A's list answered late is never cached nor shown to B", async () => {
			const a = renderHook(() => useMyAds(), { wrapper });
			await waitFor(() => expect(sent("GET", MY_ADS_URL)).toHaveLength(1));
			const lateA = sent("GET", MY_ADS_URL)[0];
			a.unmount();

			await switchToB();
			const b = renderHook(() => useMyAds(), { wrapper });
			await act(async () => lateA.resolve(json(HTTP_OK, { items: [AD_1] })));

			expect(queryClient.getQueryData(myAdsKey(USER_A))).toBeUndefined();
			expect(b.result.current.query.data?.ads).toBeUndefined();
			await answer("GET", MY_ADS_URL, json(HTTP_OK, { items: [AD_2] }));
			await waitFor(() =>
				expect(b.result.current.query.data?.ads).toEqual([AD_2]),
			);
		});

		it("A's pause answered late changes nothing in B's list", async () => {
			const a = await renderLoaded([AD_1]);
			act(() => {
				void a.result.current.setActive(AD_1.id, false);
			});
			await waitFor(() =>
				expect(sent("PATCH", `${MY_ADS_URL}/${AD_1.id}`)).toHaveLength(1),
			);
			a.unmount();

			await switchToB();
			const b = renderHook(() => useMyAds(), { wrapper });
			await answer("GET", MY_ADS_URL, json(HTTP_OK, { items: [AD_2] }));
			await waitFor(() =>
				expect(b.result.current.query.data?.ads).toEqual([AD_2]),
			);

			await answer(
				"PATCH",
				`${MY_ADS_URL}/${AD_1.id}`,
				json(HTTP_OK, { ...AD_1, active: false }),
			);
			await act(async () => {});
			expect(queryClient.getQueryData(myAdsKey(USER_A))).toBeUndefined();
			expect(b.result.current.query.data?.ads).toEqual([AD_2]);
		});
	});
});
