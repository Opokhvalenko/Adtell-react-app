/**
 * A failed API request. The UI maps `status` to its own message and never shows the server text.
 * `status` is 0 when the answer arrived but was not the shape the page expects.
 */
export class RequestError extends Error {
	constructor(
		readonly status: number,
		what: string,
	) {
		super(`${what} request failed with status ${status}`);
		this.name = "RequestError";
	}
}

export const HTTP_BAD_REQUEST = 400;
/** The session is gone even after the one refresh `apiFetch` tries. */
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_NOT_FOUND = 404;
export const HTTP_CONFLICT = 409;
/** Rate limit: the visitor should wait, not retry at once. */
export const HTTP_TOO_MANY = 429;

/** The session is gone (a 401 after the refresh): offer «Sign in», never «Try again». */
export function isSessionExpired(error: unknown): boolean {
	return error instanceof RequestError && error.status === HTTP_UNAUTHORIZED;
}

/** Shown for a 429 on every page, so the visitor reads one message for one situation. */
export const BUSY_TEXT = "Too many requests. Try again in a minute.";

const MAX_RETRIES = 2;
const HTTP_CLIENT_ERROR = 400;
const HTTP_SERVER_ERROR = 500;

/** Status of an answer that arrived in a shape the page cannot read (see `RequestError`). */
const BAD_SHAPE = 0;

/**
 * TanStack Query `retry`: a 4xx (bad input, expired session, rate limit) or an answer of the
 * wrong shape will not succeed on retry, so it shows at once; a 5xx or a network error (a
 * `TypeError` from `fetch`, never a `RequestError`) is tried twice more.
 */
export function retryUnlessClientError(
	failures: number,
	error: unknown,
): boolean {
	if (failures >= MAX_RETRIES) return false;
	if (!(error instanceof RequestError)) return true;
	if (error.status === BAD_SHAPE) return false;
	return !(
		error.status >= HTTP_CLIENT_ERROR && error.status < HTTP_SERVER_ERROR
	);
}
