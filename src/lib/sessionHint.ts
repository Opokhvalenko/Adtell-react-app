import { safeLocalStorage } from "./safe-storage";

/**
 * A marker that this browser signed in before. The session itself stays in httpOnly cookies;
 * the marker only lets a guest skip the `/auth/me` + `/auth/refresh` pair (two 401s and a wait
 * on a sleeping backend). It holds no token, only "1".
 */
export const SESSION_HINT_KEY = "adtell_session";
const SESSION_HINT_VALUE = "1";

export function hasSessionHint(): boolean {
	return safeLocalStorage.getItem(SESSION_HINT_KEY) === SESSION_HINT_VALUE;
}

export function setSessionHint(): void {
	safeLocalStorage.setItem(SESSION_HINT_KEY, SESSION_HINT_VALUE);
}

export function clearSessionHint(): void {
	safeLocalStorage.removeItem(SESSION_HINT_KEY);
}
