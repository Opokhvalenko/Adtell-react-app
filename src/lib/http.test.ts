import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, SESSION_RACE_WAIT_MS } from "./http";

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const status = (code: number) =>
	Promise.resolve({ ok: code >= 200 && code < 300, status: code } as Response);

const calledUrls = () => mockFetch.mock.calls.map(([url]) => url);

beforeEach(() => {
	mockFetch.mockReset();
});

describe("apiFetch", () => {
	it("always sends the session cookies", async () => {
		mockFetch.mockReturnValueOnce(status(200));
		await apiFetch("/api/feed");
		expect(mockFetch).toHaveBeenCalledWith("/api/feed", {
			credentials: "include",
		});
	});

	it("does not refresh on success or on errors other than 401", async () => {
		mockFetch.mockReturnValueOnce(status(200)).mockReturnValueOnce(status(403));
		await apiFetch("/api/a");
		const res = await apiFetch("/api/b");
		expect(res.status).toBe(403);
		expect(calledUrls()).toEqual(["/api/a", "/api/b"]);
	});

	it("on 401 refreshes once and retries the request", async () => {
		mockFetch
			.mockReturnValueOnce(status(401))
			.mockReturnValueOnce(status(200))
			.mockReturnValueOnce(status(200));
		const res = await apiFetch("/api/stats");
		expect(res.status).toBe(200);
		expect(calledUrls()).toEqual([
			"/api/stats",
			"/api/auth/refresh",
			"/api/stats",
		]);
	});

	it("returns the 401 without retrying when the refresh fails", async () => {
		mockFetch.mockReturnValueOnce(status(401)).mockReturnValueOnce(status(401));
		const res = await apiFetch("/api/stats");
		expect(res.status).toBe(401);
		expect(calledUrls()).toEqual(["/api/stats", "/api/auth/refresh"]);
	});

	it.each([429, 500, 503])(
		"a refresh answered %i says nothing about the session: the page gets that status, not the 401",
		async (code) => {
			mockFetch
				.mockReturnValueOnce(status(401))
				.mockReturnValueOnce(status(code));
			const res = await apiFetch("/api/stats");
			expect(res.status).toBe(code);
			expect(res.ok).toBe(false);
			expect(calledUrls()).toEqual(["/api/stats", "/api/auth/refresh"]);
		},
	);

	it("a refresh answered 404 is not passed on: deleting an ad reads 404 as «already gone»", async () => {
		mockFetch.mockReturnValueOnce(status(401)).mockReturnValueOnce(status(404));
		const res = await apiFetch("/api/ads/1", { method: "DELETE" });
		expect(res.status).toBe(502);
	});

	it("no network during the refresh is an error, not a 401, and the next request refreshes again", async () => {
		mockFetch
			.mockReturnValueOnce(status(401))
			.mockRejectedValueOnce(new TypeError("Failed to fetch"));
		await expect(apiFetch("/api/stats")).rejects.toThrow("Failed to fetch");

		mockFetch
			.mockReturnValueOnce(status(401))
			.mockReturnValueOnce(status(200))
			.mockReturnValueOnce(status(200));
		expect((await apiFetch("/api/stats")).status).toBe(200);
	});

	it("parallel 401s each get a readable answer when the one refresh fails", async () => {
		mockFetch.mockImplementation((url: string) =>
			status(url === "/api/auth/refresh" ? 503 : 401),
		);
		const answers = await Promise.all([apiFetch("/api/a"), apiFetch("/api/b")]);
		const refreshes = calledUrls().filter((url) => url === "/api/auth/refresh");
		expect(refreshes).toHaveLength(1);
		for (const res of answers) {
			expect(res.status).toBe(503);
			await expect(res.text()).resolves.toBe("");
		}
	});

	it("parallel 401s share one refresh request (the backend rotates refresh tokens)", async () => {
		mockFetch.mockImplementation((url: string) =>
			url === "/api/auth/refresh"
				? status(200)
				: status(mockFetch.mock.calls.length <= 3 ? 401 : 200),
		);
		await Promise.all([
			apiFetch("/api/a"),
			apiFetch("/api/b"),
			apiFetch("/api/c"),
		]);
		const refreshes = calledUrls().filter((url) => url === "/api/auth/refresh");
		expect(refreshes).toHaveLength(1);
	});
});

describe("apiFetch: another tab has just renewed the session (the refresh answers 409)", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("waits a moment, then sends the same request once more, without a second refresh", async () => {
		mockFetch
			.mockReturnValueOnce(status(401))
			.mockReturnValueOnce(status(409))
			.mockReturnValueOnce(status(200));
		const init = { method: "POST", body: "{}" };
		const answer = apiFetch("/api/ads", init);

		await vi.advanceTimersByTimeAsync(SESSION_RACE_WAIT_MS - 1);
		expect(calledUrls()).toEqual(["/api/ads", "/api/auth/refresh"]);
		await vi.advanceTimersByTimeAsync(1);

		expect((await answer).status).toBe(200);
		expect(calledUrls()).toEqual(["/api/ads", "/api/auth/refresh", "/api/ads"]);
		expect(mockFetch).toHaveBeenLastCalledWith("/api/ads", {
			...init,
			credentials: "include",
		});
	});

	it.each([
		[401, 502, "the new cookies may still be on their way: not signed out"],
		[404, 404, "an answer about the page's own data"],
		[503, 503, "the server's own trouble"],
	])("the repeat answered %i: the page gets %i (%s)", async (repeat, seen) => {
		mockFetch
			.mockReturnValueOnce(status(401))
			.mockReturnValueOnce(status(409))
			.mockReturnValueOnce(status(repeat));
		const answer = apiFetch("/api/stats");
		await vi.runAllTimersAsync();
		expect((await answer).status).toBe(seen);
		expect(mockFetch).toHaveBeenCalledTimes(3);
	});

	it("parallel requests share the one refresh, and each is repeated once", async () => {
		let renewed = false;
		mockFetch.mockImplementation((url: string) => {
			if (url !== "/api/auth/refresh") return status(renewed ? 200 : 401);
			renewed = true;
			return status(409);
		});
		const answers = Promise.all([apiFetch("/api/a"), apiFetch("/api/b")]);
		await vi.runAllTimersAsync();
		expect((await answers).map((res) => res.status)).toEqual([200, 200]);
		expect(calledUrls()).toEqual([
			"/api/a",
			"/api/b",
			"/api/auth/refresh",
			"/api/a",
			"/api/b",
		]);
	});
});
