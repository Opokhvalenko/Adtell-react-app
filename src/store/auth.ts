import { apiLogout, fetchMe } from "../lib/auth";
import { safeLocalStorage } from "../lib/safe-storage";
import {
	clearSessionHint,
	hasSessionHint,
	SESSION_HINT_KEY,
} from "../lib/sessionHint";
import { createStore } from "../lib/zustand";

/** Older builds persisted the whole auth store, including a session token, under this key. */
const LEGACY_PERSIST_KEY = "auth";
safeLocalStorage.removeItem(LEGACY_PERSIST_KEY);

type AuthState = {
	isLoggedIn: boolean;
	isLoading: boolean;
	hydrate: () => Promise<void>;
	logout: () => Promise<void>;
};

/**
 * Only UI state: the session itself is in httpOnly cookies, so nothing here is persisted and no
 * token is ever readable by JavaScript. A guest (no session hint) is known to be signed out at
 * once, without asking the backend.
 */
export const useAuth = createStore<AuthState>(
	"auth",
	(set) => ({
		isLoggedIn: false,
		isLoading: hasSessionHint(),

		hydrate: async () => {
			if (!hasSessionHint()) {
				set({ isLoggedIn: false, isLoading: false });
				return;
			}
			try {
				const user = await fetchMe();
				// The cookies expired or were revoked: next visit starts as a guest
				if (user === null) clearSessionHint();
				set({ isLoggedIn: user !== null });
			} catch {
				// Server unavailable (asleep, 5xx, offline): keep the hint, the next load asks again
				set({ isLoggedIn: false });
			} finally {
				set({ isLoading: false });
			}
		},

		logout: async () => {
			await apiLogout().catch(() => {});
			set({ isLoggedIn: false });
		},
	}),
	{ label: "auth", persist: false },
);

/** Signing out in another tab removes the hint there; this tab follows instead of looking signed in. */
if (typeof window !== "undefined") {
	window.addEventListener("storage", (event) => {
		const hintRemoved =
			event.key === null ||
			(event.key === SESSION_HINT_KEY && event.newValue === null);
		if (hintRemoved) useAuth.setState({ isLoggedIn: false });
	});
}
