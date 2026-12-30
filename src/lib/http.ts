import { API_BASE } from "./apiBase";

const UNAUTHORIZED = 401;
const CONFLICT = 409;
const TOO_MANY = 429;
const SERVER_ERROR = 500;
const BAD_GATEWAY = 502;
/** A guess, not measured: the other tab's answer with the new cookies is already on its way. */
export const SESSION_RACE_WAIT_MS = 500;
const REFRESH_URL = `${API_BASE}/auth/refresh`;

let refreshing: Promise<Response> | null = null;

/**
 * Exchanges the refresh cookie for a new session. Parallel callers share one request: the
 * backend rotates refresh tokens, so a second request with the same cookie would be rejected.
 * They share the answer too, so its body is never read.
 */
function refreshSession(): Promise<Response> {
	refreshing ??= fetch(REFRESH_URL, {
		method: "POST",
		credentials: "include",
	}).finally(() => {
		refreshing = null;
	});
	return refreshing;
}

/**
 * A refresh that failed without a word about the session (rate limit, 5xx), as the answer to the
 * request that needed it. Any other status becomes 502: a page would take it for an answer about
 * its own data, as deleting an ad reads 404 as «already gone».
 */
function refreshFailed(status: number): Response {
	const passedOn = status === TOO_MANY || status >= SERVER_ERROR;
	return new Response(null, { status: passedOn ? status : BAD_GATEWAY });
}

/**
 * The refresh answered 409: another tab has just renewed the session, so the request goes once
 * more with that tab's cookies. A 401 again is not «signed out»: they may still be on their way.
 */
async function afterSessionRace(
	send: () => Promise<Response>,
): Promise<Response> {
	await new Promise((resolve) => setTimeout(resolve, SESSION_RACE_WAIT_MS));
	const res = await send();
	return res.status === UNAUTHORIZED ? refreshFailed(CONFLICT) : res;
}

/**
 * `fetch` with the session cookies; on 401 refreshes the session once and retries. A 401 from
 * here means the session is gone: the refresh was refused too. No network throws, as in `fetch`.
 */
export async function apiFetch(
	url: string,
	init: RequestInit = {},
): Promise<Response> {
	const send = () => fetch(url, { ...init, credentials: "include" });
	const res = await send();
	if (res.status !== UNAUTHORIZED) return res;
	const refresh = await refreshSession();
	if (refresh.ok) return send();
	if (refresh.status === CONFLICT) return afterSessionRace(send);
	return refresh.status === UNAUTHORIZED ? res : refreshFailed(refresh.status);
}
