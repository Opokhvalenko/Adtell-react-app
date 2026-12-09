const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export const DATE_UNKNOWN = "Date unknown";

// One fixed locale and zone: the server stores UTC, and a fixed format keeps
// server-side tests and screenshots stable across machines
const ABSOLUTE = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	timeZone: "UTC",
});

/** `new Date()` is lenient ("08.12" → 2001); every format the API sends spells out the year. */
const HAS_FULL_YEAR = /\b(19|20)\d{2}\b/;

/** A `Date` for any string the API sends (ISO or `Date.toString()`), or null. */
export function parseDate(value: string | null | undefined): Date | null {
	if (!value || !HAS_FULL_YEAR.test(value)) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** "5 Oct 2025, 20:04" (UTC), or null when the value is not a date. */
export function formatAbsoluteDate(
	value: string | null | undefined,
): string | null {
	const date = parseDate(value);
	return date ? ABSOLUTE.format(date) : null;
}

/**
 * Card date: "3 h ago" inside a day, otherwise "5 Oct 2025, 20:04" (UTC).
 * A date in the future (clock skew) reads as "Just now".
 */
export function formatArticleDate(
	value: string | null | undefined,
	now: number = Date.now(),
): string {
	const date = parseDate(value);
	if (!date) return DATE_UNKNOWN;
	const age = now - date.getTime();
	if (age < MINUTE_MS) return "Just now";
	if (age < HOUR_MS) return `${Math.floor(age / MINUTE_MS)} min ago`;
	if (age < DAY_MS) return `${Math.floor(age / HOUR_MS)} h ago`;
	return ABSOLUTE.format(date);
}

/** "bbc.co.uk" for "https://www.bbc.co.uk/news/1"; null when the link is not a web URL. */
export function sourceName(link: string | null | undefined): string | null {
	if (!link) return null;
	try {
		const url = new URL(link);
		if (url.protocol !== "http:" && url.protocol !== "https:") return null;
		return url.hostname.replace(/^www\./, "");
	} catch {
		return null;
	}
}

/** From here a count is shown short ("2.1M"): the full number no longer fits a tile on a phone. */
const COMPACT_FROM = 1_000_000;
const FULL_COUNT = new Intl.NumberFormat("en-US");
const COMPACT_COUNT = new Intl.NumberFormat("en-US", {
	notation: "compact",
	maximumFractionDigits: 1,
});

/** "1,240" for a count under a million, "2.1B" above it. */
export function formatCount(value: number): string {
	return value < COMPACT_FROM
		? FULL_COUNT.format(value)
		: COMPACT_COUNT.format(value);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
});
const DAY_MONTH_YEAR = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "UTC",
});

function parseDay(value: string): Date | null {
	if (!DAY.test(value)) return null;
	const date = new Date(`${value}T00:00:00Z`);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * "9 Nov – 9 Dec 2026" for two `YYYY-MM-DD` days (UTC); both years when they differ,
 * null when either value is not such a day.
 */
export function formatDayRange(from: string, to: string): string | null {
	const start = parseDay(from);
	const end = parseDay(to);
	if (!start || !end) return null;
	const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
	const first = (sameYear ? DAY_MONTH : DAY_MONTH_YEAR).format(start);
	return `${first} – ${DAY_MONTH_YEAR.format(end)}`;
}
