import { reportError } from "@/reporting/errors";
import { API_BASE } from "./apiBase";
import { apiFetch } from "./http";
import { isRecord } from "./isRecord";
import { clearSessionHint, setSessionHint } from "./sessionHint";

export type SessionUser = { id: string; email: string };

/** A failed sign-in, registration or demo request. The UI picks its own text by status. */
export class AuthRequestError extends Error {
	constructor(readonly status: number) {
		super(`Auth request failed with status ${status}`);
		this.name = "AuthRequestError";
	}
}

/** Sign-in requests on their way: two at once are possible (the form's and the demo's). */
let signInsRunning = 0;

/**
 * True while a sign-in runs. A check of the old session must not start then: its late 401 makes
 * the server clear the cookies, also those just set.
 */
export function isSignInRunning(): boolean {
	return signInsRunning > 0;
}

/**
 * Always a JSON body: the server refuses others, which a form on another site could send.
 * The answer's body is not read: the caller asks `/me` next, the one check of the session, so
 * an unreadable body never turns a sign-in that worked into an error.
 */
async function postAuth(
	path: "login" | "register" | "demo",
	body: { email: string; password: string } | Record<string, never>,
): Promise<void> {
	signInsRunning++;
	try {
		const res = await fetch(`${API_BASE}/auth/${path}`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			credentials: "include",
			body: JSON.stringify(body),
		});
		if (!res.ok) throw new AuthRequestError(res.status);
		// The cookies are set at this point
		setSessionHint();
	} finally {
		signInsRunning--;
	}
}

/** The session lives in httpOnly cookies set by the backend. */
export function apiLogin(email: string, password: string): Promise<void> {
	return postAuth("login", { email, password });
}

export function apiRegister(email: string, password: string): Promise<void> {
	return postAuth("register", { email, password });
}

/** The shared demo account: the server signs in without a password (404 when not configured). */
export function apiDemoLogin(): Promise<void> {
	return postAuth("demo", {});
}

const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY = 429;
/** Not an HTTP status: `/me` answered, but not with a user. */
const BAD_SHAPE = 0;

/** The `/me` answer as a user: a non-empty `id` and a text `email`; anything else is `null`. */
function toSessionUser(v: unknown): SessionUser | null {
	if (!isRecord(v)) return null;
	const { id, email } = v;
	if (typeof id !== "string" || id === "" || typeof email !== "string") {
		return null;
	}
	return { id, email };
}

export const AUTH_ERROR_TEXT = {
	credentials: "Wrong email or password.",
	taken: "This email is already registered.",
	busy: "Too many attempts. Try again in a few minutes.",
	demoUnavailable: "The demo account is not available right now.",
	failed: "Something went wrong. Please try again.",
	sessionUnconfirmed:
		"You are signed in, but the server could not confirm the session yet. Please try again in a moment.",
} as const;

export function authErrorMessage(error: unknown): string {
	const status = error instanceof AuthRequestError ? error.status : 0;
	if (status === HTTP_UNAUTHORIZED) return AUTH_ERROR_TEXT.credentials;
	if (status === HTTP_CONFLICT) return AUTH_ERROR_TEXT.taken;
	if (status === HTTP_TOO_MANY) return AUTH_ERROR_TEXT.busy;
	if (status === HTTP_NOT_FOUND) return AUTH_ERROR_TEXT.demoUnavailable;
	return AUTH_ERROR_TEXT.failed;
}

/**
 * Current user, refreshing an expired access token once; `null` only when the server says the
 * session is gone (401). Any other failure (a waking backend answering 502/503, or an answer
 * that is not a user) throws, so the caller does not mistake "server unavailable" for
 * "signed out".
 */
export async function fetchMe(): Promise<SessionUser | null> {
	const res = await apiFetch(`${API_BASE}/auth/me`);
	if (res.status === HTTP_UNAUTHORIZED) return null;
	if (!res.ok) throw new AuthRequestError(res.status);
	const user = toSessionUser(await res.json().catch(() => null));
	if (!user) {
		// The body stays out of the report: it would hold the email
		reportError(new Error("Session: /me answer with an unexpected shape"), {
			where: "fetchMe",
		});
		throw new AuthRequestError(BAD_SHAPE);
	}
	return user;
}

/** A sleeping backend wakes in well under this; longer means the sign-out did not get through. */
export const LOGOUT_TIMEOUT_MS = 10_000;

/**
 * Ends the session on the server. Throws when it did not (network error, timeout or a non-2xx):
 * the httpOnly cookies are then still valid, so the session hint stays and the caller must not
 * show the reader as signed out.
 */
export async function apiLogout(): Promise<void> {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), LOGOUT_TIMEOUT_MS);
	try {
		const res = await fetch(`${API_BASE}/auth/logout`, {
			method: "POST",
			credentials: "include",
			signal: controller.signal,
		});
		if (!res.ok) throw new AuthRequestError(res.status);
	} finally {
		clearTimeout(timer);
	}
	clearSessionHint();
}
