import { apiLogout, fetchMe } from "../lib/auth";
import { forgetServerPageTrip } from "../lib/leavePage";
import { forgetUserQueries } from "../lib/query";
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
	/** Id of the signed-in account; `null` for a guest or while it is not known yet. */
	userId: string | null;
	isLoading: boolean;
	/**
	 * This browser signed in before, but the server did not say whether the session is still
	 * good (asleep, 5xx, offline). Not «signed out»: RequireAuth offers to ask again.
	 */
	sessionUnknown: boolean;
	/** Asks the backend who is signed in; resolves to the new `isLoggedIn`. */
	hydrate: () => Promise<boolean>;
	/**
	 * Asks again after `sessionUnknown`. `isLoading` hides every way to sign in meanwhile, as on
	 * the first load: a late 401 to this check would end the session just started.
	 */
	recheck: () => void;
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
	/** The demo sign-in has just worked and the visitor has not been told yet, or is being told. */
	demoNotice: boolean;
	showDemoNotice: () => void;
	hideDemoNotice: () => void;
	/**
	 * A request answered 401 even after the refresh: the server session is gone. Shows the reader
	 * as signed out, so RequireAuth sends them to sign in and back to the page they were on.
	 */
	endExpiredSession: () => void;
};

/**
 * Signed out: cached data of the old account must not reach whoever signs in next on this tab.
 * Returned as a partial state for `set`.
 */
function signedOut(): Pick<
	AuthState,
	"isLoggedIn" | "userId" | "logoutFailed" | "sessionUnknown" | "demoNotice"
> {
	forgetUserQueries();
	return {
		isLoggedIn: false,
		userId: null,
		logoutFailed: false,
		sessionUnknown: false,
		demoNotice: false,
	};
}

/** One sign-out request at a time: the desktop bar and the mobile panel share it. */
let logoutInFlight: Promise<boolean> | null = null;

/**
 * Only UI state: the session itself is in httpOnly cookies, so nothing here is persisted and no
 * token is ever readable by JavaScript. A guest (no session hint) is known to be signed out at
 * once, without asking the backend.
 */
export const useAuth = createStore<AuthState>("auth", (set, get) => ({
	isLoggedIn: false,
	userId: null,
	isLoading: hasSessionHint(),
	sessionUnknown: false,
	logoutPending: false,
	logoutFailed: false,
	demoNotice: false,

	hydrate: async () => {
		if (!hasSessionHint()) {
			set({ ...signedOut(), isLoading: false });
			return false;
		}
		let userId: string | null = null;
		try {
			const user = await fetchMe();
			// The cookies expired or were revoked: next visit starts as a guest
			if (user === null) clearSessionHint();
			// Signed out in another tab meanwhile: this answer is older than the sign-out
			userId = hasSessionHint() ? (user?.id ?? null) : null;
		} catch {
			// Server unavailable (asleep, 5xx, offline): keep the hint, the next load asks again
		} finally {
			// Another account (or none) now: the previous one's cached data goes
			if (userId !== get().userId) forgetUserQueries();
			set({
				isLoggedIn: userId !== null,
				userId,
				isLoading: false,
				logoutFailed: false,
				// No user, yet the hint is still there: a 401 (or a sign-out in another tab
				// meanwhile) would have removed it, so the server did not say
				sessionUnknown: userId === null && hasSessionHint(),
			});
		}
		return userId !== null;
	},

	recheck: () => {
		set({ isLoading: true });
		void get().hydrate();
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
		set(signedOut());
	},

	clearLogoutError: () => set({ logoutFailed: false }),

	showDemoNotice: () => set({ demoNotice: true }),
	hideDemoNotice: () => set({ demoNotice: false }),

	endExpiredSession: () => {
		clearSessionHint();
		forgetServerPageTrip();
		set(signedOut());
	},
}));

/**
 * The ad event log has the prices of the account's own ads, and Ad Demo shows it to a guest too:
 * it goes with the account. Emptied in place, as the ad modules keep using the same array.
 */
useAuth.subscribe((now, before) => {
	if (before.userId !== null && now.userId !== before.userId) {
		window.__adslog?.splice(0);
	}
});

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
		useAuth.setState(signedOut());
	});
}
