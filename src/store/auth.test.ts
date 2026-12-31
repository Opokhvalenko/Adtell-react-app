import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiLogin, LOGOUT_TIMEOUT_MS } from "../lib/auth";
import { queryClient, userQueryKey } from "../lib/query";
import { SESSION_HINT_KEY } from "../lib/sessionHint";
import { reportError } from "../reporting/errors";
import { useAuth } from "./auth";

vi.mock("../reporting/errors", () => ({ reportError: vi.fn() }));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function response(status: number, data: unknown = {}) {
	return Promise.resolve({
		ok: status >= 200 && status < 300,
		status,
		json: () => Promise.resolve(data),
		text: () => Promise.resolve(JSON.stringify(data)),
		headers: new Headers({ "content-type": "application/json" }),
	});
}

const ME = { id: "u1", email: "user@example.com" };

beforeEach(() => {
	useAuth.setState({
		isLoggedIn: false,
		isLoading: true,
		userId: null,
		sessionUnknown: false,
	});
	mockFetch.mockReset();
	// Most cases are a browser that signed in before; the guest cases remove it
	localStorage.setItem(SESSION_HINT_KEY, "1");
});

afterEach(() => {
	vi.restoreAllMocks();
	localStorage.clear();
});

describe("auth store", () => {
	it("keeps no token in state and persists only the session marker", async () => {
		mockFetch.mockReturnValueOnce(response(200, ME));
		await useAuth.getState().hydrate();
		expect(Object.keys(useAuth.getState())).not.toContain("token");
		expect(localStorage.getItem("auth")).toBeNull();
		expect({ ...localStorage }).toEqual({ [SESSION_HINT_KEY]: "1" });
	});

	it.each([
		[200, true],
		[401, false],
		[503, false],
	])(
		"hydrate resolves to the session state (/me answered %i)",
		async (status, expected) => {
			mockFetch.mockReturnValue(
				response(status, status === 200 ? ME : undefined),
			);

			await expect(useAuth.getState().hydrate()).resolves.toBe(expected);
			expect(useAuth.getState().isLoggedIn).toBe(expected);
		},
	);

	describe("the ad event log", () => {
		const log = () => {
			const entries = [{ ts: 1, type: "hb:bidWon", payload: { cpm: 7.77 } }];
			window.__adslog = entries;
			return entries;
		};
		afterEach(() => Reflect.deleteProperty(window, "__adslog"));

		it.each([
			["signing out", () => useAuth.getState().completeLogout()],
			["an expired session", () => useAuth.getState().endExpiredSession()],
			["another account", () => useAuth.setState({ userId: "u2" })],
		])("%s empties it in place", (_, end) => {
			useAuth.setState({ isLoggedIn: true, userId: "u1" });
			const entries = log();
			end();
			expect(window.__adslog).toBe(entries);
			expect(entries).toEqual([]);
		});

		it("a guest's session check and sign-in keep it", async () => {
			localStorage.clear();
			const entries = log();
			await useAuth.getState().hydrate();
			useAuth.setState({ isLoggedIn: true, userId: "u1" });
			expect(entries).toHaveLength(1);
		});
	});

	it("signing out forgets a trip to a backend page", async () => {
		sessionStorage.setItem(
			"adtell_server_page_hop",
			JSON.stringify({ path: "/create-lineitem", at: Date.now() }),
		);
		mockFetch.mockReturnValue(response(204));

		expect(await useAuth.getState().logout()).toBe(true);
		useAuth.getState().completeLogout();

		expect(sessionStorage.getItem("adtell_server_page_hop")).toBeNull();
	});

	describe("session hint", () => {
		it("a guest (no hint) is signed out at once and the backend is not asked", async () => {
			localStorage.removeItem(SESSION_HINT_KEY);

			await useAuth.getState().hydrate();

			expect(mockFetch).not.toHaveBeenCalled();
			expect(useAuth.getState().isLoggedIn).toBe(false);
			expect(useAuth.getState().isLoading).toBe(false);
		});

		it("a successful sign-in sets the hint", async () => {
			localStorage.removeItem(SESSION_HINT_KEY);
			mockFetch.mockReturnValueOnce(response(200, ME));

			await apiLogin("user@example.com", "secret-pass");

			expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
		});

		it("a failed sign-in does not set it", async () => {
			localStorage.removeItem(SESSION_HINT_KEY);
			mockFetch.mockReturnValueOnce(response(401));

			await expect(apiLogin("user@example.com", "wrong")).rejects.toThrow();

			expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
		});

		it("expired cookies: one 401 pair, then the hint is cleared", async () => {
			mockFetch
				.mockReturnValueOnce(response(401))
				.mockReturnValueOnce(response(401));

			await useAuth.getState().hydrate();

			expect(mockFetch).toHaveBeenCalledTimes(2);
			expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
		});

		it("a /me answer of the wrong shape keeps the hint, like a 503", async () => {
			mockFetch.mockReturnValueOnce(response(200, { id: 5 }));

			await expect(useAuth.getState().hydrate()).resolves.toBe(false);

			expect(mockFetch).toHaveBeenCalledTimes(1);
			expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
		});

		it("a waking backend (503) keeps the hint: unavailable is not signed out", async () => {
			mockFetch.mockReturnValueOnce(response(503));

			await useAuth.getState().hydrate();

			expect(mockFetch).toHaveBeenCalledTimes(1);
			expect(useAuth.getState().isLoggedIn).toBe(false);
			expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
		});

		it("signing out in another tab signs this tab out too", () => {
			useAuth.setState({ isLoggedIn: true });
			sessionStorage.setItem(
				"adtell_server_page_hop",
				JSON.stringify({ path: "/create-lineitem", at: Date.now() }),
			);

			window.dispatchEvent(
				new StorageEvent("storage", {
					key: SESSION_HINT_KEY,
					newValue: null,
					storageArea: localStorage,
				}),
			);

			expect(useAuth.getState().isLoggedIn).toBe(false);
			// This tab's trip marker goes too, so a quick new sign-in is not read as a bounce
			expect(sessionStorage.getItem("adtell_server_page_hop")).toBeNull();
		});

		it("localStorage cleared in another tab (key null) signs this tab out", () => {
			useAuth.setState({ isLoggedIn: true });

			window.dispatchEvent(
				new StorageEvent("storage", { key: null, storageArea: localStorage }),
			);

			expect(useAuth.getState().isLoggedIn).toBe(false);
		});

		it("a sessionStorage clear in a same-origin frame does not sign this tab out", () => {
			useAuth.setState({ isLoggedIn: true });

			window.dispatchEvent(
				new StorageEvent("storage", { key: null, storageArea: sessionStorage }),
			);

			expect(useAuth.getState().isLoggedIn).toBe(true);
		});

		it("an unrelated key changing in another tab changes nothing", () => {
			useAuth.setState({ isLoggedIn: true });

			window.dispatchEvent(
				new StorageEvent("storage", {
					key: "theme",
					newValue: null,
					storageArea: localStorage,
				}),
			);

			expect(useAuth.getState().isLoggedIn).toBe(true);
		});

		it("a failed logout keeps the hint: the server session is still valid", async () => {
			mockFetch.mockRejectedValueOnce(new Error("offline"));

			await useAuth.getState().logout();

			expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
		});

		it("a network error keeps the hint (the server may just be asleep)", async () => {
			mockFetch.mockRejectedValueOnce(new Error("network error"));

			await useAuth.getState().hydrate();

			expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
		});

		it("logout clears the hint", async () => {
			mockFetch.mockReturnValueOnce(response(200));

			await useAuth.getState().logout();

			expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
		});
	});

	describe("hydrate", () => {
		it("logs in when /auth/me returns the user", async () => {
			mockFetch.mockReturnValueOnce(response(200, ME));

			await useAuth.getState().hydrate();

			expect(useAuth.getState().isLoggedIn).toBe(true);
			expect(useAuth.getState().isLoading).toBe(false);
		});

		it("refreshes an expired access token once and retries /auth/me", async () => {
			mockFetch
				.mockReturnValueOnce(response(401))
				.mockReturnValueOnce(response(200, ME))
				.mockReturnValueOnce(response(200, ME));

			await useAuth.getState().hydrate();

			expect(useAuth.getState().isLoggedIn).toBe(true);
			expect(mockFetch.mock.calls.map(([url]) => url)).toEqual([
				"/api/auth/me",
				"/api/auth/refresh",
				"/api/auth/me",
			]);
		});

		it("stays logged out when the refresh is rejected", async () => {
			mockFetch
				.mockReturnValueOnce(response(401))
				.mockReturnValueOnce(response(401));

			await useAuth.getState().hydrate();

			expect(useAuth.getState().isLoggedIn).toBe(false);
			expect(useAuth.getState().isLoading).toBe(false);
			expect(mockFetch).toHaveBeenCalledTimes(2);
		});

		it("handles a network error", async () => {
			mockFetch.mockRejectedValueOnce(new Error("network error"));

			await useAuth.getState().hydrate();

			expect(useAuth.getState().isLoggedIn).toBe(false);
			expect(useAuth.getState().isLoading).toBe(false);
		});
	});

	describe("session unknown: signed in before, and the server did not say", () => {
		const unknown = () => useAuth.getState().sessionUnknown;
		const signOutElsewhere = () => {
			localStorage.removeItem(SESSION_HINT_KEY);
			window.dispatchEvent(
				new StorageEvent("storage", {
					key: SESSION_HINT_KEY,
					newValue: null,
					storageArea: localStorage,
				}),
			);
		};

		it.each([
			["/me 503", [() => response(503)]],
			["/me of the wrong shape", [() => response(200, { id: 5 })]],
			["no network", [() => Promise.reject(new TypeError("offline"))]],
			["refresh 503", [() => response(401), () => response(503)]],
			["refresh 429", [() => response(401), () => response(429)]],
			[
				"no network on refresh",
				[() => response(401), () => Promise.reject(new TypeError("offline"))],
			],
		])("%s: unknown, and the hint stays", async (_name, answers) => {
			for (const answer of answers) mockFetch.mockImplementationOnce(answer);
			await expect(useAuth.getState().hydrate()).resolves.toBe(false);
			expect(unknown()).toBe(true);
			expect(useAuth.getState().isLoading).toBe(false);
			expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
		});

		describe("another tab has just renewed the session (refresh 409)", () => {
			beforeEach(() => {
				vi.useFakeTimers();
				mockFetch
					.mockReturnValueOnce(response(401))
					.mockReturnValueOnce(response(409));
			});

			afterEach(() => {
				vi.useRealTimers();
			});

			it("the repeated /me brings the user: signed in", async () => {
				mockFetch.mockReturnValueOnce(response(200, ME));
				const check = useAuth.getState().hydrate();
				await vi.runAllTimersAsync();
				await expect(check).resolves.toBe(true);
				expect(unknown()).toBe(false);
			});

			it("the repeated /me is still 401: unknown, and the hint stays", async () => {
				mockFetch.mockReturnValueOnce(response(401));
				const check = useAuth.getState().hydrate();
				await vi.runAllTimersAsync();
				await expect(check).resolves.toBe(false);
				expect(mockFetch).toHaveBeenCalledTimes(3);
				expect(unknown()).toBe(true);
				expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
			});

			it("that tab signed out during the wait: a guest, not «unknown»", async () => {
				mockFetch.mockReturnValueOnce(response(401));
				const check = useAuth.getState().hydrate();
				await vi.advanceTimersByTimeAsync(1);
				expect(mockFetch).toHaveBeenCalledTimes(2);
				signOutElsewhere();
				await vi.runAllTimersAsync();
				await expect(check).resolves.toBe(false);
				expect(mockFetch).toHaveBeenCalledTimes(3);
				expect(unknown()).toBe(false);
				expect(useAuth.getState().isLoggedIn).toBe(false);
			});
		});

		it("401 from /me and from the refresh: known, signed out", async () => {
			useAuth.setState({ sessionUnknown: true });
			mockFetch.mockImplementation(() => response(401));
			await useAuth.getState().hydrate();
			expect(unknown()).toBe(false);
			expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
		});

		it("a later answer with the user: known, signed in", async () => {
			useAuth.setState({ sessionUnknown: true });
			mockFetch.mockReturnValueOnce(response(200, ME));
			await useAuth.getState().hydrate();
			expect(unknown()).toBe(false);
			expect(useAuth.getState().isLoggedIn).toBe(true);
		});

		it("signing out in another tab makes it known", () => {
			useAuth.setState({ sessionUnknown: true, isLoading: false });
			signOutElsewhere();
			expect(unknown()).toBe(false);
		});

		it.each([
			["503", () => response(503)],
			["200 with the user", () => response(200, ME)],
		])(
			"signing out in another tab while the check runs: a late %s leaves a guest",
			async (_name, late) => {
				let answer: (value: unknown) => void = () => {};
				mockFetch.mockReturnValueOnce(
					new Promise((resolve) => {
						answer = resolve;
					}),
				);
				const check = useAuth.getState().hydrate();
				signOutElsewhere();
				answer(await late());
				await expect(check).resolves.toBe(false);
				expect(unknown()).toBe(false);
				expect(useAuth.getState().isLoggedIn).toBe(false);
				expect(useAuth.getState().userId).toBeNull();
			},
		);
	});

	describe("logout", () => {
		beforeEach(() => {
			useAuth.setState({
				isLoggedIn: true,
				logoutPending: false,
				logoutFailed: false,
			});
		});

		it("ends the session on the server and resolves true; the caller completes it", async () => {
			mockFetch.mockReturnValueOnce(response(200));

			await expect(useAuth.getState().logout()).resolves.toBe(true);

			expect(mockFetch).toHaveBeenCalledWith(
				"/api/auth/logout",
				expect.objectContaining({ method: "POST", credentials: "include" }),
			);
			// Not yet: the header leaves the page first, so the auth guard cannot redirect to /login
			expect(useAuth.getState().isLoggedIn).toBe(true);
			useAuth.getState().completeLogout();
			expect(useAuth.getState().isLoggedIn).toBe(false);
			expect(useAuth.getState().logoutFailed).toBe(false);
		});

		it.each([
			[
				"the network is down",
				() => mockFetch.mockRejectedValueOnce(new Error("offline")),
			],
			["the server fails", () => mockFetch.mockReturnValueOnce(response(500))],
			[
				"the server limits requests",
				() => mockFetch.mockReturnValueOnce(response(429)),
			],
		])(
			"stays signed in and flags the error when %s",
			async (_case, arrange) => {
				arrange();

				await expect(useAuth.getState().logout()).resolves.toBe(false);

				expect(useAuth.getState().isLoggedIn).toBe(true);
				expect(useAuth.getState().logoutFailed).toBe(true);
				expect(useAuth.getState().logoutPending).toBe(false);
				expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
				expect(reportError).toHaveBeenCalledWith(expect.anything(), {
					where: "logout",
				});
			},
		);

		it("is pending while the request runs", async () => {
			let answer: (value: unknown) => void = () => {};
			mockFetch.mockReturnValueOnce(
				new Promise((resolve) => {
					answer = resolve;
				}),
			);

			const done = useAuth.getState().logout();
			expect(useAuth.getState().logoutPending).toBe(true);
			answer(await response(200));
			await done;
			expect(useAuth.getState().logoutPending).toBe(false);
		});

		it("two calls at once send one request and share the result", async () => {
			mockFetch.mockReturnValueOnce(response(200));

			const [a, b] = await Promise.all([
				useAuth.getState().logout(),
				useAuth.getState().logout(),
			]);

			expect([a, b]).toEqual([true, true]);
			expect(mockFetch).toHaveBeenCalledTimes(1);
		});

		it("a server that never answers ends in the error state", async () => {
			vi.useFakeTimers();
			try {
				mockFetch.mockImplementationOnce(
					(_url: string, init: RequestInit) =>
						new Promise((_resolve, reject) => {
							init.signal?.addEventListener("abort", () =>
								reject(new DOMException("aborted", "AbortError")),
							);
						}),
				);

				const done = useAuth.getState().logout();
				await vi.advanceTimersByTimeAsync(LOGOUT_TIMEOUT_MS);

				await expect(done).resolves.toBe(false);
				expect(useAuth.getState().logoutFailed).toBe(true);
				expect(useAuth.getState().logoutPending).toBe(false);
			} finally {
				vi.useRealTimers();
			}
		});

		it("a retry after a failure clears the error", async () => {
			mockFetch.mockReturnValueOnce(response(500));
			await useAuth.getState().logout();
			expect(useAuth.getState().logoutFailed).toBe(true);

			mockFetch.mockReturnValueOnce(response(200));
			await expect(useAuth.getState().logout()).resolves.toBe(true);
			expect(useAuth.getState().logoutFailed).toBe(false);
		});

		it("signing out in another tab clears this tab's error", () => {
			useAuth.setState({ logoutFailed: true });

			window.dispatchEvent(
				new StorageEvent("storage", {
					key: SESSION_HINT_KEY,
					newValue: null,
					storageArea: localStorage,
				}),
			);

			expect(useAuth.getState().isLoggedIn).toBe(false);
			expect(useAuth.getState().logoutFailed).toBe(false);
		});
	});

	describe("account cache", () => {
		const ADS_A = userQueryKey(ME.id, "myAds");
		const OTHER = { id: "u2", email: "other@example.com" };

		beforeEach(() => {
			queryClient.clear();
			queryClient.setQueryData(ADS_A, ["ad of u1"]);
			queryClient.setQueryData(["feed"], ["public"]);
		});

		it("hydrate keeps the signed-in user's id", async () => {
			mockFetch.mockReturnValueOnce(response(200, ME));
			await useAuth.getState().hydrate();
			expect(useAuth.getState().userId).toBe(ME.id);
		});

		it("the same account again keeps its cached data", async () => {
			useAuth.setState({ isLoggedIn: true, userId: ME.id });
			mockFetch.mockReturnValueOnce(response(200, ME));
			await useAuth.getState().hydrate();
			expect(queryClient.getQueryData(ADS_A)).toEqual(["ad of u1"]);
		});

		it("another account signing in drops the previous account's data, not public data", async () => {
			useAuth.setState({ isLoggedIn: true, userId: ME.id });
			mockFetch.mockReturnValueOnce(response(200, OTHER));
			await useAuth.getState().hydrate();
			expect(useAuth.getState().userId).toBe(OTHER.id);
			expect(queryClient.getQueryData(ADS_A)).toBeUndefined();
			expect(queryClient.getQueryData(["feed"])).toEqual(["public"]);
		});

		it("an expired session drops it", async () => {
			useAuth.setState({ isLoggedIn: true, userId: ME.id });
			mockFetch
				.mockReturnValueOnce(response(401))
				.mockReturnValueOnce(response(401));
			await useAuth.getState().hydrate();
			expect(useAuth.getState().userId).toBeNull();
			expect(queryClient.getQueryData(ADS_A)).toBeUndefined();
		});

		it("no session hint (signed out elsewhere) drops it", async () => {
			useAuth.setState({ isLoggedIn: true, userId: ME.id });
			localStorage.removeItem(SESSION_HINT_KEY);
			await useAuth.getState().hydrate();
			expect(useAuth.getState().userId).toBeNull();
			expect(queryClient.getQueryData(ADS_A)).toBeUndefined();
			expect(mockFetch).not.toHaveBeenCalled();
		});

		it("a server that does not answer (503) shows signed out and drops it, as before", async () => {
			useAuth.setState({ isLoggedIn: true, userId: ME.id });
			mockFetch.mockReturnValueOnce(response(503));
			await useAuth.getState().hydrate();
			expect(useAuth.getState().isLoggedIn).toBe(false);
			expect(useAuth.getState().userId).toBeNull();
			expect(queryClient.getQueryData(ADS_A)).toBeUndefined();
		});

		it("a /me answer of the wrong shape ends like a 503: no user, the account's data dropped", async () => {
			useAuth.setState({ isLoggedIn: true, userId: ME.id });
			mockFetch.mockReturnValueOnce(response(200, {}));
			await useAuth.getState().hydrate();
			expect(useAuth.getState().userId).toBeNull();
			expect(queryClient.getQueryData(ADS_A)).toBeUndefined();
			expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
		});

		it("an expired session seen by a page signs out, clears the hint and drops the cache", () => {
			useAuth.setState({ isLoggedIn: true, userId: ME.id });
			useAuth.getState().endExpiredSession();
			expect(useAuth.getState().isLoggedIn).toBe(false);
			expect(useAuth.getState().userId).toBeNull();
			expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
			expect(queryClient.getQueryData(ADS_A)).toBeUndefined();
		});

		it("signing out drops it", () => {
			useAuth.setState({ isLoggedIn: true, userId: ME.id });
			useAuth.getState().completeLogout();
			expect(useAuth.getState().userId).toBeNull();
			expect(queryClient.getQueryData(ADS_A)).toBeUndefined();
		});

		it("signing out in another tab drops it", () => {
			useAuth.setState({ isLoggedIn: true, userId: ME.id });
			window.dispatchEvent(
				new StorageEvent("storage", {
					key: SESSION_HINT_KEY,
					newValue: null,
					storageArea: localStorage,
				}),
			);
			expect(useAuth.getState().userId).toBeNull();
			expect(queryClient.getQueryData(ADS_A)).toBeUndefined();
		});
	});
});
