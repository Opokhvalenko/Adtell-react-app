import { next } from "@vercel/functions";
import { withEdgeSecret } from "./src/edge/edgeSecret";

/**
 * Vercel Routing Middleware for the paths that `vercel.json` rewrites to the API. It adds the
 * edge secret so the API can trust the visitor address Vercel forwards (one rate-limit bucket
 * per visitor instead of one per Vercel egress address).
 */
export const config = {
	// SPIKE ONLY: `/spike-echo/:path*` (rewritten to a request echo) is removed before merge
	matcher: [
		"/api/:path*",
		"/create-lineitem",
		"/public/:path*",
		"/spike-echo/:path*",
	],
};

/**
 * Fails open by design: a missing or malformed env value only leaves the header out (the API
 * then keeps its shared fallback key). No try/catch: `withEdgeSecret` cannot throw, and a bare
 * fallback `next()` without the header list would forward a client-sent secret upstream.
 */
export default function middleware(request: Request): Response {
	return next({
		request: {
			headers: withEdgeSecret(request.headers, process.env.EDGE_PROXY_SECRET),
		},
	});
}
