import type { Breadcrumb, ErrorEvent } from "@sentry/react";

/** Value Sentry shows in place of removed data. */
export const FILTERED = "[filtered]";

/** Keys whose values must never leave the browser (`passw` skips `bypass`, `passive`). */
const SENSITIVE_KEY =
	/passw|passphrase|^pass$|token|secret|authori[sz]ation|cookie|session|^sid$|jwt|bearer|credential|[cx]srf|e-?mail|api[-_]?key/i;
/** Keys that hold a URL (`url`, `http.url`, `referrer`…): query and fragment are removed. */
const URL_KEY = /(^|[._-])(url|href|referr?er|location|from|to)$/i;
/**
 * An absolute or root-relative URL followed by a query string or a fragment.
 * Known gap: a path with `(`/`)` or a relative path without a leading `/` is not stripped.
 */
const URL_WITH_QUERY = /((?:https?:\/\/|\/)[^\s?#"'<>()]*)[?#][^\s"'<>()]+/gi;
/** Also IDN domains (`пошта.укр`) and `%40`; no `/` or `:`, so a URL path keeps its other parts. */
const EMAIL = /[^\s@"'<>()/:]+(?:@|%40)[^\s@"'<>()/:]+\.\p{L}{2,}/giu;
const BEARER = /\bBearer\s+[\w.~+/=-]+/gi;
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]*/g;
/**
 * `token=…`, `password: …`, `"token":"…"`, escaped `\"token\":\"…\"`, also with a prefix
 * or suffix (`csrf_token`, `x-api-key`, `secret_key`). `sid` only as a word or after `-`/`_`
 * (`resid=5` stays). No lookbehind: Safari < 16.4 cannot parse it and the bundle would fail.
 * A quoted value is filtered up to its closing, unescaped quote (`"pa\\"ss"` whole);
 * an unquoted one up to a space , & or }.
 */
const SECRET_PAIR =
	/(\b(?:[\w-]*?(?:token|secret|passw(?:or)?d|api[-_]?key)|(?:[\w-]*[_-])?sid)[\w-]*(?:\\?["'])?\s*[:=]\s*)(\\"(?:[^"\\]|\\[^"])*\\"|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\\?["']?[^\s"',&}\\]+)/gi;
const LEADING_QUOTE = /^\\?["']/;

function filterSecretPair(_match: string, key: string, value: string): string {
	const quote = LEADING_QUOTE.exec(value)?.[0] ?? "";
	return `${key}${quote}${FILTERED}${quote}`;
}

/**
 * Each line is cut before the regexes run: on one long token (a base64 data URL)
 * they take quadratic time — 50 000 chars froze the page for 4 s; 1000 chars ≈ 4 ms.
 * Per line, so a long component stack (many short lines) stays whole.
 */
const MAX_LINE_LENGTH = 1000;
const TRUNCATED = "…";
/** Deeper values are replaced: guards against circular objects. */
const MAX_DEPTH = 8;

/** Removes the query string and the fragment: they can carry emails and tokens. */
export function stripUrl(url: string): string {
	const cut = url.search(/[?#]/);
	return cut === -1 ? url : url.slice(0, cut);
}

/** Free text (error and breadcrumb messages): no emails, URL queries, bearer/JWT values or `token=` pairs. */
export function redactText(text: string): string {
	return text.split("\n").map(redactLine).join("\n");
}

function redactLine(line: string): string {
	// The cut drops the last, possibly partial token, so half an email never leaks
	const bounded =
		line.length > MAX_LINE_LENGTH
			? `${line.slice(0, MAX_LINE_LENGTH).replace(/\S*$/, "")}${TRUNCATED}`
			: line;
	return bounded
		.replace(URL_WITH_QUERY, "$1")
		.replace(EMAIL, FILTERED)
		.replace(BEARER, `Bearer ${FILTERED}`)
		.replace(JWT, FILTERED)
		.replace(SECRET_PAIR, filterSecretPair);
}

/** A URL value: no query or fragment, and no email in the path (`/users/a@b.co`). */
function scrubUrl(url: string): string {
	return redactText(stripUrl(url));
}

/** Returns a copy with sensitive keys filtered, URLs stripped and text redacted. */
export function redact(value: unknown, depth = 0): unknown {
	if (depth > MAX_DEPTH) return FILTERED;
	if (typeof value === "string") return redactText(value);
	if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
	if (value instanceof Error) {
		return { name: value.name, message: redactText(value.message) };
	}
	if (value === null || typeof value !== "object") return value;

	const out: Record<string, unknown> = {};
	for (const [key, v] of Object.entries(value)) {
		if (SENSITIVE_KEY.test(key)) out[key] = FILTERED;
		else if (URL_KEY.test(key) && typeof v === "string") out[key] = scrubUrl(v);
		else out[key] = redact(v, depth + 1);
	}
	return out;
}

function scrubBody(data: unknown): unknown {
	if (typeof data !== "string") return redact(data);
	try {
		return redact(JSON.parse(data));
	} catch {
		return SENSITIVE_KEY.test(data) ? FILTERED : redactText(data);
	}
}

function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb {
	const out: Breadcrumb = { ...crumb };
	if (crumb.message) out.message = redactText(crumb.message);
	if (crumb.data) out.data = redact(crumb.data) as Breadcrumb["data"];
	return out;
}

type SentryException = NonNullable<
	NonNullable<ErrorEvent["exception"]>["values"]
>[number];
type StackFrame = NonNullable<
	NonNullable<SentryException["stacktrace"]>["frames"]
>[number];

function scrubFrame(frame: StackFrame): StackFrame {
	const out: StackFrame = { ...frame };
	if (frame.filename) out.filename = stripUrl(frame.filename);
	if (frame.abs_path) out.abs_path = stripUrl(frame.abs_path);
	return out;
}

function scrubException(ex: SentryException): SentryException {
	const out: SentryException = { ...ex };
	if (ex.value) out.value = redactText(ex.value);
	if (ex.stacktrace?.frames) {
		out.stacktrace = {
			...ex.stacktrace,
			frames: ex.stacktrace.frames.map(scrubFrame),
		};
	}
	return out;
}

/**
 * Sentry `beforeSend`: no cookies, headers, query strings, emails or sensitive fields,
 * also inside exception and breadcrumb messages.
 * Returns a new event; the input is not changed.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
	const out: ErrorEvent = { ...event };

	if (event.request) {
		const { url, data, headers } = event.request;
		out.request = {};
		if (url !== undefined) out.request.url = scrubUrl(url);
		if (data !== undefined) out.request.data = scrubBody(data);
		// Sentry derives the browser and OS from it; Cookie and Referer are dropped
		const userAgent = headers?.["User-Agent"];
		if (userAgent) out.request.headers = { "User-Agent": userAgent };
	}
	if (event.message) out.message = redactText(event.message);
	if (event.logentry?.message) {
		out.logentry = {
			...event.logentry,
			message: redactText(event.logentry.message),
		};
	}
	if (event.exception?.values) {
		out.exception = {
			...event.exception,
			values: event.exception.values.map(scrubException),
		};
	}
	if (event.transaction) out.transaction = scrubUrl(event.transaction);
	if (event.tags) out.tags = redact(event.tags) as ErrorEvent["tags"];
	if (event.extra) out.extra = redact(event.extra) as ErrorEvent["extra"];
	if (event.contexts) {
		out.contexts = redact(event.contexts) as ErrorEvent["contexts"];
	}
	if (event.breadcrumbs)
		out.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
	if (event.user) {
		const { id } = event.user;
		out.user = id === undefined ? {} : { id: redact(id) as typeof id };
	}

	return out;
}
