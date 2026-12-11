/**
 * Proof for the API that a request came through this Vercel project. The API trusts the
 * visitor address Vercel forwards only when this header carries the shared secret; a request
 * sent straight to the API host cannot pick its own rate-limit key.
 */
export const EDGE_SECRET_HEADER = "x-adtell-edge-secret";

/** The format of `openssl rand -hex 32`. Anything else (a pasted newline, a blank) is ignored. */
const EDGE_SECRET_FORMAT = /^[0-9a-f]{64}$/;

/**
 * Headers for the upstream request: a copy of the incoming ones without any client-sent secret,
 * plus the configured secret when it is well-formed. Never throws on a bad value: the request
 * then goes on without the header and the API keeps its shared fallback key.
 */
export function withEdgeSecret(
	incoming: Headers,
	secret: string | undefined,
): Headers {
	const headers = new Headers(incoming);
	headers.delete(EDGE_SECRET_HEADER);
	if (secret !== undefined && EDGE_SECRET_FORMAT.test(secret)) {
		headers.set(EDGE_SECRET_HEADER, secret);
	}
	return headers;
}
