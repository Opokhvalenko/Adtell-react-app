/**
 * What the site's middleware tells the API about a visitor. The API counts a request against
 * the visitor address in `VISITOR_IP_HEADER` only when `EDGE_SECRET_HEADER` carries the shared
 * secret, so a request sent straight to the API host cannot pick its own rate-limit key.
 */
export const EDGE_SECRET_HEADER = "x-adtell-edge-secret";
export const VISITOR_IP_HEADER = "x-adtell-visitor-ip";
/**
 * The visitor's country for the ad server's country rule. Sent only next to the secret, so the
 * API can trust it; a client-sent one is always dropped, else a visitor could pick their own ads.
 */
export const VISITOR_COUNTRY_HEADER = "x-adtell-visitor-country";

/**
 * Address headers a client can send itself. The API has seen client-sent values in them through
 * the site (the middleware's header copy is the likely path), so the copy never carries them;
 * the API does not read them for the visitor either.
 */
export const CLIENT_ADDRESS_HEADERS = [
	"x-forwarded-for",
	"x-vercel-forwarded-for",
	"x-real-ip",
] as const;

/** The format of `openssl rand -hex 32`. Anything else (a pasted newline, a blank) is ignored. */
const EDGE_SECRET_FORMAT = /^[0-9a-f]{64}$/;

/** An ISO 3166-1 alpha-2 code as Vercel reports it; anything else leaves the country out. */
const COUNTRY_FORMAT = /^[A-Z]{2}$/;

/**
 * Headers for the upstream request: a copy of the incoming ones without any client-sent secret,
 * visitor, country or address header, plus the secret and the visitor, both or neither: only when
 * the secret is well-formed and the caller found the visitor's address. `visitorIp` must already
 * be a validated IP (`middleware.ts` checks it with `isIP`); any other string could make
 * `headers.set` throw. Otherwise the request goes on without both and the API falls back to a
 * shared key. The country goes only with both, and only in the two-letter form; without it the
 * API treats the country as unknown.
 */
export function withEdgeSecret(
	incoming: Headers,
	secret: string | undefined,
	visitorIp: string | undefined,
	visitorCountry?: string,
): Headers {
	const headers = new Headers(incoming);
	for (const name of [
		EDGE_SECRET_HEADER,
		VISITOR_IP_HEADER,
		VISITOR_COUNTRY_HEADER,
		...CLIENT_ADDRESS_HEADERS,
	]) {
		headers.delete(name);
	}
	if (
		secret !== undefined &&
		EDGE_SECRET_FORMAT.test(secret) &&
		visitorIp !== undefined
	) {
		headers.set(EDGE_SECRET_HEADER, secret);
		headers.set(VISITOR_IP_HEADER, visitorIp);
		if (visitorCountry !== undefined && COUNTRY_FORMAT.test(visitorCountry)) {
			headers.set(VISITOR_COUNTRY_HEADER, visitorCountry);
		}
	}
	return headers;
}
