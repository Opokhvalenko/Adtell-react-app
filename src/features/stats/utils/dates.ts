import { EVENT_RETENTION_DAYS } from "@/config/analytics";
import { formatAbsoluteDate } from "@/lib/format";

/**
 * The backend groups statistics by UTC day, so the page works in UTC calendar days too:
 * `toISOString()` dates and local "today" disagree around midnight (00:30 in Kyiv is still
 * yesterday in UTC), and mixing them showed the wrong range.
 */
const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` of the current UTC day. */
export function utcToday(now = new Date()): string {
	return now.toISOString().slice(0, 10);
}

const UTC_HOUR = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})Z$/;

/** "21 Dec 2026, 12:00" for a stored UTC hour (`2026-12-21T12:00Z`), null for anything else. */
export function formatUtcHour(raw: string): string | null {
	const match = UTC_HOUR.exec(raw);
	const day = match && formatAbsoluteDate(match[1]);
	return day ? `${day}, ${match[2]}` : null;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` of a day that exists: not 31 February. */
export function isRealDay(text: string): boolean {
	const ms = DAY.test(text) ? Date.parse(`${text}T00:00:00Z`) : Number.NaN;
	return !Number.isNaN(ms) && utcToday(new Date(ms)) === text;
}

/** Moves a `YYYY-MM-DD` day by whole days. */
export function addDays(ymd: string, days: number): string {
	return new Date(Date.parse(`${ymd}T00:00:00Z`) + days * DAY_MS)
		.toISOString()
		.slice(0, 10);
}

/**
 * The first UTC day with all its events: the backend deletes each event `EVENT_RETENTION_DAYS`
 * after its own time, so the day before this one is already partly gone.
 */
export function firstFullDataDay(today = utcToday()): string {
	return addDays(today, -(EVENT_RETENTION_DAYS - 1));
}
