import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiLogin } from "../lib/auth";
import { SESSION_HINT_KEY } from "../lib/sessionHint";
import { useAuth } from "./auth";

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
	useAuth.setState({ isLoggedIn: false, isLoading: true });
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

	it("signing out forgets a trip to a backend page", async () => {
		sessionStorage.setItem(
			"adtell_server_page_hop",
			JSON.stringify({ path: "/create-lineitem", at: Date.now() }),
		);
		mockFetch.mockReturnValue(response(204));

		await useAuth.getState().logout();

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
				new StorageEvent("storage", { key: SESSION_HINT_KEY, newValue: null }),
			);

			expect(useAuth.getState().isLoggedIn).toBe(false);
			// This tab's trip marker goes too, so a quick new sign-in is not read as a bounce
			expect(sessionStorage.getItem("adtell_server_page_hop")).toBeNull();
		});

		it("an unrelated key changing in another tab changes nothing", () => {
			useAuth.setState({ isLoggedIn: true });

			window.dispatchEvent(
				new StorageEvent("storage", { key: "theme", newValue: null }),
			);

			expect(useAuth.getState().isLoggedIn).toBe(true);
		});

		it("logout clears the hint even when the request fails", async () => {
			mockFetch.mockRejectedValueOnce(new Error("offline"));

			await useAuth.getState().logout();

			expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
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

	describe("logout", () => {
		it("clears auth state", async () => {
			useAuth.setState({ isLoggedIn: true });
			mockFetch.mockReturnValueOnce(response(200));

			await useAuth.getState().logout();

			expect(useAuth.getState().isLoggedIn).toBe(false);
			expect(mockFetch).toHaveBeenCalledWith("/api/auth/logout", {
				method: "POST",
				credentials: "include",
			});
		});

		it("clears state even if the API call fails", async () => {
			useAuth.setState({ isLoggedIn: true });
			mockFetch.mockRejectedValueOnce(new Error("offline"));

			await useAuth.getState().logout();

			expect(useAuth.getState().isLoggedIn).toBe(false);
		});
	});
});
