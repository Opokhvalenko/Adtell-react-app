import { isIP } from "node:net";
import { ipAddress, next } from "@vercel/functions";
// `.js`: Vercel type-checks this file with `nodenext` resolution, which needs the extension
import { withEdgeSecret } from "./src/edge/edgeSecret.js";

/**
 * Vercel Routing Middleware for the paths that `vercel.json` rewrites to the API. It names the
 * visitor's address and country for the API, next to the edge secret that proves the request
 * came through here (one rate-limit bucket per visitor instead of one per Vercel egress address;
 * the ad server's country rule from a value the visitor cannot set).
 */
export const config = {
	// Vercel builds a middleware without this on the deprecated edge runtime. Node runs in the
	// project region (`vercel.json` `regions`: fra1, next to the API)
	runtime: "nodejs",
	// The same paths as the API rewrites in `vercel.json`: a rewrite missing here would reach the
	// API without the secret and the visitor (one shared bucket again). `:path*` does not match
	// the bare trailing slash on Vercel (`/api/` got the app shell on the PR #123 preview), so
	// `/api/` and `/public/` are listed on their own
	matcher: [
		"/api/:path*",
		"/api/",
		"/create-lineitem",
		"/public/:path*",
		"/public/",
	],
};

/**
 * The header Vercel sets to the visitor's country. Read directly, not through `geolocation()`:
 * that also decodes the city header with `decodeURIComponent`, which throws on a malformed value
 * and would fail every API request. The value is the same `geolocation(request).country`.
 */
const VERCEL_COUNTRY_HEADER = "x-vercel-ip-country";

/** The visitor's address as Vercel reports it (`x-real-ip`), only when it is one address. */
function visitorAddress(request: Request): string | undefined {
	const ip = ipAddress(request);
	return ip !== undefined && isIP(ip) !== 0 ? ip : undefined;
}

/**
 * Fails open by design: a missing or malformed env value or visitor address only leaves the
 * headers out (the API then falls back to a shared key), and a missing country only the country.
 * No try/catch: nothing here throws, and a bare fallback `next()` without the header list would
 * forward client-sent headers.
 */
export default function middleware(request: Request): Response {
	return next({
		request: {
			headers: withEdgeSecret(
				request.headers,
				process.env.EDGE_PROXY_SECRET,
				visitorAddress(request),
				// Format checked in `withEdgeSecret`
				request.headers.get(VERCEL_COUNTRY_HEADER) ?? undefined,
			),
		},
	});
}
