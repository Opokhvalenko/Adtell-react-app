import { toHttpUrl } from "./url";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Every word the article date can show. */
export const DATE_TEXT = {
	unknown: "Date unknown",
	justNow: "Just now",
	minAgo: (minutes: number): string => `${minutes} min ago`,
	hAgo: (hours: number): string => `${hours} h ago`,
};

// A fixed locale (the UI is English) and the visitor's own zone: an ad created at 11:31
// in Prague reads 11:31 there. No `timeZone`, so the formatter takes the zone it is built in
const ABSOLUTE_OPTIONS: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "short",
	year: "numeric",
	hour: "2-digit",
	minute: "2-digit",
};

/** Built per call: a formatter fixes the zone when it is created, so one made at import would keep a stale zone. */
function absoluteFormat(date: Date): string {
	return new Intl.DateTimeFormat("en-GB", ABSOLUTE_OPTIONS).format(date);
}

/** A day with no time ("2026-12-07"): the same day in every zone, so its formatters stay in UTC. */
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
const MONTH_YEAR = new Intl.DateTimeFormat("en-GB", {
	month: "long",
	year: "numeric",
	timeZone: "UTC",
});
const FULL_DATE = new Intl.DateTimeFormat("en-GB", {
	weekday: "long",
	day: "numeric",
	month: "long",
	year: "numeric",
	timeZone: "UTC",
});

/** A date up to this far ahead is clock skew ("Just now"); further ahead it is not "now". */
const FUTURE_TOLERANCE_MS = 5 * MINUTE_MS;

/**
 * `new Date()` is lenient ("08.12" or "foo 2001" become dates), so only the two shapes the API
 * sends are accepted: ISO, and the older `Date.toString()` text.
 * "2026-12-07" (a day, read as UTC midnight) or "2026-12-07T10:00:00.000Z" / "…+02:00".
 * A time without a zone is rejected: it is ambiguous, and the browser would guess its own zone.
 */
const ISO_DATE =
	/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2}))?$/;
/** "Mon Dec 07 2026 10:00:00 GMT+0000 (Coordinated Universal Time)". */
const LEGACY_DATE =
	/^[A-Z][a-z]{2} [A-Z][a-z]{2} \d{2} \d{4} \d{2}:\d{2}:\d{2} GMT[+-]\d{4}(?: \([^()]*\))?$/;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/** False for "2026-02-30": V8 rolls it over to 2 March, Firefox says Invalid Date. */
function isRealIsoDay(text: string): boolean {
	const match = ISO_DAY.exec(text);
	if (!match) return false;
	const [year, month, day] = [match[1], match[2], match[3]].map(Number);
	const utc = new Date(Date.UTC(year, month - 1, day));
	return (
		utc.getUTCFullYear() === year &&
		utc.getUTCMonth() === month - 1 &&
		utc.getUTCDate() === day
	);
}

/** A `Date` for an ISO or `Date.toString()` value, or null for anything else. */
export function parseDate(value: string | null | undefined): Date | null {
	const text = value?.trim();
	if (!text) return null;
	const iso = ISO_DATE.test(text);
	if (!(iso || LEGACY_DATE.test(text))) return null;
	if (iso && !isRealIsoDay(text)) return null;
	const date = new Date(text);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * The first valid date, e.g. `pubDate` with `createdAt` as fallback. A date too far ahead
 * is a bad value, so a later plausible one wins over it; it is kept only when nothing else is valid.
 */
export function firstValidDate(
	...values: ReadonlyArray<string | null | undefined>
): string | null {
	let farAhead: string | null = null;
	for (const value of values) {
		const date = parseDate(value);
		if (!date || !value) continue;
		if (!isTooFarAhead(date)) return value;
		farAhead ??= value;
	}
	return farAhead;
}

/** True for a date further in the future than clock skew explains. */
export function isTooFarAhead(date: Date, now: number = Date.now()): boolean {
	return date.getTime() - now > FUTURE_TOLERANCE_MS;
}

/** True for "2026-12-07": a day with no time, the same day in every zone. */
function isDayOnly(value: Date | string | null | undefined): value is string {
	return typeof value === "string" && DAY.test(value.trim());
}

/**
 * "5 Oct 2025, 20:04" in the visitor's zone, "7 Dec 2026" for a day with no time
 * (a string only: a `Date` has lost that, so pass the raw value), or null when the value is not a date.
 */
export function formatAbsoluteDate(
	value: Date | string | null | undefined,
): string | null {
	const date = value instanceof Date ? value : parseDate(value);
	// An Invalid Date would make Intl throw a RangeError
	if (!date || Number.isNaN(date.getTime())) return null;
	// Local time would move a day to the day before in the Americas, with an invented hour
	return isDayOnly(value) ? DAY_MONTH_YEAR.format(date) : absoluteFormat(date);
}

/**
 * Card date: "3 h ago" inside a day, otherwise "5 Oct 2025, 20:04" in the visitor's zone
 * ("7 Dec 2026" for a day with no time). Up to 5 min ahead (clock skew) reads as "Just now";
 * further ahead, the full date.
 */
export function formatArticleDate(
	value: string | null | undefined,
	now: number = Date.now(),
): string {
	const date = parseDate(value);
	if (!date) return DATE_TEXT.unknown;
	if (isDayOnly(value)) return DAY_MONTH_YEAR.format(date);
	if (isTooFarAhead(date, now)) return absoluteFormat(date);
	const age = now - date.getTime();
	if (age < MINUTE_MS) return DATE_TEXT.justNow;
	if (age < HOUR_MS) return DATE_TEXT.minAgo(Math.floor(age / MINUTE_MS));
	if (age < DAY_MS) return DATE_TEXT.hAgo(Math.floor(age / HOUR_MS));
	return absoluteFormat(date);
}

/** "bbc.co.uk" for "https://www.bbc.co.uk/news/1"; null when the link is not a web URL. */
export function sourceName(link: string | null | undefined): string | null {
	const href = toHttpUrl(link);
	return href ? new URL(href).hostname.replace(/^www\./, "") : null;
}

/** From here a count is shown short ("2.1M"): the full number no longer fits a tile on a phone. */
export const COMPACT_FROM = 1_000_000;
const FULL_COUNT = new Intl.NumberFormat("en-US");
const COMPACT_COUNT = new Intl.NumberFormat("en-US", {
	notation: "compact",
	maximumFractionDigits: 1,
});

/** "2,147,483,647": every digit, grouped the same way on every device (the UI is English). */
export function formatFullCount(value: number): string {
	return FULL_COUNT.format(value);
}

/** "1,240" for a count under a million, "2.1B" above it. */
export function formatCount(value: number): string {
	return value < COMPACT_FROM
		? formatFullCount(value)
		: COMPACT_COUNT.format(value);
}

/** A real `YYYY-MM-DD` day at UTC midnight; null for anything else, "2026-02-30" too. */
function parseDay(value: string): Date | null {
	if (!DAY.test(value) || !isRealIsoDay(value)) return null;
	return new Date(`${value}T00:00:00Z`);
}

/**
 * "9 Nov – 9 Dec 2026" for two `YYYY-MM-DD` days (UTC); both years when they differ, one day
 * when they are the same, null when either value is not such a day.
 */
export function formatDayRange(from: string, to: string): string | null {
	const start = parseDay(from);
	const end = parseDay(to);
	if (!start || !end) return null;
	if (from === to) return DAY_MONTH_YEAR.format(end);
	const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
	const first = (sameYear ? DAY_MONTH : DAY_MONTH_YEAR).format(start);
	return `${first} – ${DAY_MONTH_YEAR.format(end)}`;
}

function formatDay(format: Intl.DateTimeFormat, value: string): string | null {
	const day = parseDay(value);
	return day ? format.format(day) : null;
}

/** "13 Dec" for a `YYYY-MM-DD` day (chart axis); null when it is not a real day. */
export function formatDayMonth(value: string): string | null {
	return formatDay(DAY_MONTH, value);
}

/** "December 2026" for a `YYYY-MM-DD` day (calendar title); null when it is not a real day. */
export function formatMonthYear(value: string): string | null {
	return formatDay(MONTH_YEAR, value);
}

/** "Tuesday 1 December 2026" for a `YYYY-MM-DD` day (calendar day name); null when not a real day. */
export function formatFullDate(value: string): string | null {
	return formatDay(FULL_DATE, value);
}
