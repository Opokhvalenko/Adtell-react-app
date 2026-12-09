import { apiLogout, fetchMe } from "../lib/auth";
import { forgetServerPageTrip } from "../lib/leavePage";
import { safeLocalStorage } from "../lib/safe-storage";
import {
	clearSessionHint,
	hasSessionHint,
	SESSION_HINT_KEY,
} from "../lib/sessionHint";
import { createStore } from "../lib/zustand";
import { reportError } from "../reporting/errors";

/** Older builds persisted the whole auth store, including a session token, under this key. */
const LEGACY_PERSIST_KEY = "auth";
safeLocalStorage.removeItem(LEGACY_PERSIST_KEY);

type AuthState = {
	isLoggedIn: boolean;
	isLoading: boolean;
	/** Asks the backend who is signed in; resolves to the new `isLoggedIn`. */
	hydrate: () => Promise<boolean>;
	/** True while a sign-out request is on its way. */
	logoutPending: boolean;
	/** The last sign-out did not reach the server: the reader is still signed in there. */
	logoutFailed: boolean;
	/**
	 * Ends the session on the server; resolves to whether it worked. It does NOT flip `isLoggedIn`:
	 * the caller leaves a signed-in-only page first and then calls `completeLogout`, so the auth
	 * guard never sends the reader to /login on the way out.
	 */
	logout: () => Promise<boolean>;
	/** Shows the reader as signed out; call after `logout()` resolved to true. */
	completeLogout: () => void;
	clearLogoutError: () => void;
};

/** One sign-out request at a time: the desktop bar and the mobile panel share it. */
let logoutInFlight: Promise<boolean> | null = null;

/**
 * Only UI state: the session itself is in httpOnly cookies, so nothing here is persisted and no
 * token is ever readable by JavaScript. A guest (no session hint) is known to be signed out at
 * once, without asking the backend.
 */
export const useAuth = createStore<AuthState>("auth", (set) => ({
	isLoggedIn: false,
	isLoading: hasSessionHint(),
	logoutPending: false,
	logoutFailed: false,

	hydrate: async () => {
		if (!hasSessionHint()) {
			set({ isLoggedIn: false, isLoading: false });
			return false;
		}
		let isLoggedIn = false;
		try {
			const user = await fetchMe();
			// The cookies expired or were revoked: next visit starts as a guest
			if (user === null) clearSessionHint();
			isLoggedIn = user !== null;
		} catch {
			// Server unavailable (asleep, 5xx, offline): keep the hint, the next load asks again
		} finally {
			set({ isLoggedIn, isLoading: false, logoutFailed: false });
		}
		return isLoggedIn;
	},

	logout: () => {
		logoutInFlight ??= (async () => {
			set({ logoutPending: true, logoutFailed: false });
			try {
				await apiLogout();
				return true;
			} catch (e: unknown) {
				reportError(e, { where: "logout" });
				set({ logoutFailed: true });
				return false;
			} finally {
				set({ logoutPending: false });
				logoutInFlight = null;
			}
		})();
		return logoutInFlight;
	},

	completeLogout: () => {
		forgetServerPageTrip();
		set({ isLoggedIn: false, logoutFailed: false });
	},

	clearLogoutError: () => set({ logoutFailed: false }),
}));

/** Signing out in another tab removes the hint there; this tab follows instead of looking signed in. */
if (typeof window !== "undefined") {
	window.addEventListener("storage", (event) => {
		// The hint lives in localStorage; a sessionStorage event (same-origin frame) says nothing about it
		if (event.storageArea !== window.localStorage) return;
		const hintRemoved =
			event.key === null ||
			(event.key === SESSION_HINT_KEY && event.newValue === null);
		if (!hintRemoved) return;
		// sessionStorage is per tab: forget this tab's backend-page trip as logout() would
		forgetServerPageTrip();
		useAuth.setState({ isLoggedIn: false, logoutFailed: false });
	});
}
