/**
 * Date helpers for the news feed.
 * The backend sends ISO strings, or (older versions) `Date#toString()` text.
 * Only those two shapes are accepted: `Date.parse` alone is lenient and turns
 * strings like "5" or "08.12" into confident dates in 2001.
 * Locale and time zone default to the reader's browser.
 */

export type DateFormatOptions = {
	locale?: string;
	timeZone?: string;
};

/** "2026-12-07" or "2026-12-07T10:00:00.000Z". */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(?:T|$)/;
/** "Mon Dec 07 2026 10:00:00 GMT+0000 (Coordinated Universal Time)". */
const LEGACY_DATE =
	/^[A-Z][a-z]{2} [A-Z][a-z]{2} \d{2} \d{4} \d{2}:\d{2}:\d{2} GMT[+-]\d{4}/;

const SECOND_MS = 1000;
const MINUTE_S = 60;
const HOUR_S = 60 * MINUTE_S;
const DAY_S = 24 * HOUR_S;
const WEEK_S = 7 * DAY_S;
const MONTH_S = 30 * DAY_S;
/** 12 "months" of 30 days, so 360-364 days read "last year", not "12 months ago". */
const YEAR_S = 12 * MONTH_S;
/** Dates further ahead than this (clock skew aside) are not trusted for "x ago". */
const FUTURE_TOLERANCE_MS = 5 * MINUTE_S * SECOND_MS;

/** Largest unit first: the first one the gap fills at least once is used. */
const RELATIVE_UNITS: ReadonlyArray<
	readonly [Intl.RelativeTimeFormatUnit, number]
> = [
	["year", YEAR_S],
	["month", MONTH_S],
	["week", WEEK_S],
	["day", DAY_S],
	["hour", HOUR_S],
	["minute", MINUTE_S],
];

/** Milliseconds since epoch, or null for a missing, unknown-shaped or invalid value. */
export function parseDate(value: string | null | undefined): number | null {
	if (!value) return null;
	const text = value.trim();
	if (!ISO_DATE.test(text) && !LEGACY_DATE.test(text)) return null;
	const ms = Date.parse(text);
	return Number.isNaN(ms) ? null : ms;
}

/** The first value that is a valid date, e.g. `pubDate` with `createdAt` as fallback. */
export function firstValidDate(
	...values: ReadonlyArray<string | null | undefined>
): string | null {
	return values.find((value) => parseDate(value) !== null) ?? null;
}

/** ISO string for `<time dateTime>`, or undefined when the value is not a date. */
export function toIsoDate(
	value: string | null | undefined,
): string | undefined {
	const ms = parseDate(value);
	return ms === null ? undefined : new Date(ms).toISOString();
}

/** "Dec 7, 2026, 10:00 AM" in the reader's locale; "" when there is no valid date. */
export function formatArticleDate(
	value: string | null | undefined,
	{ locale, timeZone }: DateFormatOptions = {},
): string {
	const ms = parseDate(value);
	if (ms === null) return "";
	return new Intl.DateTimeFormat(locale, {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone,
	}).format(ms);
}

/**
 * "now", "5 minutes ago", "yesterday", "last year".
 * "" when there is no valid date or the date is in the future beyond the tolerance.
 */
export function formatRelative(
	value: string | null | undefined,
	now: number = Date.now(),
	{ locale }: Pick<DateFormatOptions, "locale"> = {},
): string {
	const ms = parseDate(value);
	if (ms === null || ms - now > FUTURE_TOLERANCE_MS) return "";
	const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
	const gapS = Math.max(0, Math.floor((now - ms) / SECOND_MS));
	for (const [unit, unitS] of RELATIVE_UNITS) {
		if (gapS >= unitS) return rtf.format(-Math.floor(gapS / unitS), unit);
	}
	return rtf.format(0, "second");
}

/** The newest valid date among the values, as the original string; null when none parse. */
export function newestDate(
	values: ReadonlyArray<string | null | undefined>,
): string | null {
	let newest: { value: string; ms: number } | null = null;
	for (const value of values) {
		const ms = parseDate(value);
		if (ms === null || !value) continue;
		if (!newest || ms > newest.ms) newest = { value, ms };
	}
	return newest?.value ?? null;
}
