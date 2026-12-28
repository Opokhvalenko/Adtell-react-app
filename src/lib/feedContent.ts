/** A short plain-text teaser: about two lines of a card. */
export const EXCERPT_MAX = 160;

export type FeedContentSummary = {
	excerpt: string | null;
	points: number | null;
	comments: number | null;
	discussionUrl: string | null;
};

// Hacker News RSS puts these service lines into every item's content
const SERVICE_LINE = /^(Article URL|Comments URL|Points|# Comments):/i;
const POINTS_LABEL = /^Points:\s*/i;
const COMMENTS_LABEL = /^# Comments:\s*/i;
const DISCUSSION_LABEL = /^Comments URL:\s*/i;
/** The whole value, nothing before or after it. */
const COUNT = /^\d+$/;
/** The whole address, nothing before or after it: it becomes a link. */
const DISCUSSION_URL = /^https:\/\/news\.ycombinator\.com\/item\?id=\d+$/;

/**
 * What stands after the label in the last such line. Only the last one: Hacker News adds its
 * lines at the end, the author's text is above.
 */
function serviceValue(
	lines: string[],
	label: RegExp,
	expected: RegExp,
): string | null {
	const line = lines.filter((l) => label.test(l)).at(-1);
	const value = line?.replace(label, "") ?? "";
	return expected.test(value) ? value : null;
}

function countFrom(lines: string[], label: RegExp): number | null {
	const value = serviceValue(lines, label, COUNT);
	return value === null ? null : Number(value);
}

/** Cuts at a word boundary so that the text plus "…" stays within `max` characters. */
export function clampText(text: string, max: number): string {
	if (text.length <= max) return text;
	const room = text.slice(0, max - 1);
	const lastSpace = room.lastIndexOf(" ");
	const cut = lastSpace > max / 2 ? room.slice(0, lastSpace) : room;
	return `${cut.trimEnd()}…`;
}

/**
 * Reads the RSS item HTML as text only (DOMParser builds an inert document: no scripts run,
 * nothing loads) and returns a teaser plus the Hacker News points, comment count and
 * discussion address.
 */
export function summarizeFeedContent(
	html: string | null | undefined,
): FeedContentSummary {
	if (!html) {
		return { excerpt: null, points: null, comments: null, discussionUrl: null };
	}
	const doc = new DOMParser().parseFromString(html, "text/html");
	// Code is not text: drop it before reading
	for (const el of doc.querySelectorAll("script, style, noscript, template"))
		el.remove();
	// Block elements become line breaks, so service lines stay separate
	for (const el of doc.querySelectorAll("p, br, li, div")) el.append("\n");
	const lines = (doc.body.textContent ?? "")
		.split("\n")
		.map((line) => line.replace(/\s+/g, " ").trim());
	const prose = lines
		.filter((line) => line && !SERVICE_LINE.test(line))
		.join(" ");
	return {
		excerpt: prose ? clampText(prose, EXCERPT_MAX) : null,
		points: countFrom(lines, POINTS_LABEL),
		comments: countFrom(lines, COMMENTS_LABEL),
		discussionUrl: serviceValue(lines, DISCUSSION_LABEL, DISCUSSION_URL),
	};
}
