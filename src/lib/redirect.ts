const HOME = "/";
const MAX_NEXT_LENGTH = 512;
// Pages a user should never be sent back to after signing in
const AUTH_PATHS = ["/login", "/register"];
const PROBE_ORIGIN = "https://app.invalid";
// biome-ignore lint/suspicious/noControlCharactersInRegex: the point is to reject them
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

type LocationLike = { pathname: string; search?: unknown; hash?: unknown };

function isLocationLike(value: unknown): value is LocationLike {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as { pathname?: unknown }).pathname === "string"
	);
}

function toPath(raw: unknown): string | null {
	if (typeof raw === "string") return raw;
	if (!isLocationLike(raw)) return null;
	const search = typeof raw.search === "string" ? raw.search : "";
	const hash = typeof raw.hash === "string" ? raw.hash : "";
	return `${raw.pathname}${search}${hash}`;
}

/**
 * The router matches decoded, case-insensitive paths and ignores a trailing slash; compare the
 * same way. A malformed escape is kept as is (safeNextPath has already rejected those).
 */
function routeKey(pathname: string): string {
	let decoded = pathname;
	try {
		decoded = decodeURIComponent(pathname);
	} catch {
		// keep the raw value
	}
	return decoded.toLowerCase().replace(/\/+$/, "");
}

function looksExternal(path: string): boolean {
	return path.startsWith("//") || path.includes("\\");
}

/**
 * Where to go after signing in. Only a path on this site is accepted: another origin, a
 * protocol-relative or `javascript:` address, backslashes, control characters (also when
 * percent-encoded) and over-long values all fall back to the home page.
 */
export function safeNextPath(raw: unknown): string {
	const path = toPath(raw);
	if (!path || path.length > MAX_NEXT_LENGTH) return HOME;
	if (!path.startsWith("/") || looksExternal(path)) return HOME;
	if (CONTROL_CHARS.test(path)) return HOME;

	let decoded: string;
	try {
		decoded = decodeURIComponent(path);
	} catch {
		return HOME;
	}
	if (looksExternal(decoded) || CONTROL_CHARS.test(decoded)) return HOME;

	const url = new URL(path, PROBE_ORIGIN);
	if (url.origin !== PROBE_ORIGIN) return HOME;
	if (AUTH_PATHS.includes(routeKey(url.pathname))) return HOME;
	return path;
}

/**
 * The route guard saves the page in `state.from`; the backend's own pages send `?next=`.
 * The saved location wins because the app itself wrote it.
 */
function savedFrom(state: unknown): unknown {
	return typeof state === "object" && state !== null && "from" in state
		? (state as { from: unknown }).from
		: undefined;
}

export function nextPathFrom(state: unknown, search: string): string {
	const from = savedFrom(state);
	if (from !== undefined) return safeNextPath(from);
	return safeNextPath(new URLSearchParams(search).get("next"));
}

/** What a feed card hands to the article page; only these two strings are carried over. */
export type ArticleLinkState = { url?: string; title?: string };

function pickArticleState(raw: unknown): ArticleLinkState | undefined {
	if (typeof raw !== "object" || raw === null) return undefined;
	const { url, title } = raw as Record<string, unknown>;
	const picked: ArticleLinkState = {};
	if (typeof url === "string") picked.url = url;
	if (typeof title === "string") picked.title = title;
	return picked.url === undefined && picked.title === undefined
		? undefined
		: picked;
}

/**
 * Pages served by the backend through the static host's rewrite (`vercel.json`), not by the
 * router: they need a full page load.
 */
export const SERVER_PAGES: readonly string[] = ["/create-lineitem"];

export type NextTarget = {
	path: string;
	state?: ArticleLinkState;
	fullReload: boolean;
};

/** Where to send a user who has just signed in, with the article link state kept. */
export function nextTargetFrom(state: unknown, search: string): NextTarget {
	const path = nextPathFrom(state, search);
	const from = savedFrom(state);
	const fromState =
		typeof from === "object" && from !== null && "state" in from
			? pickArticleState((from as { state: unknown }).state)
			: undefined;
	const pathname = routeKey(new URL(path, PROBE_ORIGIN).pathname);
	return {
		path,
		state: fromState,
		fullReload: SERVER_PAGES.includes(pathname),
	};
}

/** True when the sign-in page was opened on the way to another page. */
export function hasPendingRedirect(state: unknown, search: string): boolean {
	return nextPathFrom(state, search) !== HOME;
}

export type AuthPath = "/login" | "/register";

/** Where the visitor is now: the parts of a router location a sign-in link needs. */
type CurrentLocation = { pathname: string; search: string; state: unknown };

export type AuthLink = {
	to: { pathname: AuthPath; search: string };
	state: unknown;
};

/** True when `pathname` is `target` the way the router matches it (case, trailing slash). */
export function isOnPath(pathname: string, target: string): boolean {
	return routeKey(pathname) === routeKey(target);
}

/** True on the sign-in and sign-up pages. */
export function isAuthPath(pathname: string): boolean {
	return AUTH_PATHS.includes(routeKey(pathname));
}

/**
 * A link to the sign-in or sign-up page. Between those two pages it keeps the page the visitor
 * was going to: `?next=` is rebuilt from the validated target (the saved `state.from`, else
 * `?next=`; other parameters and an unsafe target are dropped) and the saved `state.from` is passed
 * on too, nothing else from the state. From any other page it carries nothing: that page's query
 * is not a redirect target.
 */
export function authLinkTo(target: AuthPath, from: CurrentLocation): AuthLink {
	if (!isAuthPath(from.pathname)) {
		return { to: { pathname: target, search: "" }, state: undefined };
	}
	// The saved page wins, as when signing in: then the link also works in a new tab
	const next = nextPathFrom(from.state, from.search);
	const search = next === HOME ? "" : `?next=${encodeURIComponent(next)}`;
	// Only the saved page goes on: anything else (a prefilled email) belongs to one link
	const saved = savedFrom(from.state);
	return {
		to: { pathname: target, search },
		state: saved === undefined ? undefined : { from: saved },
	};
}
