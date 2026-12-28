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
const POINTS = /Points:\s*(\d+)/i;
const COMMENTS = /#\s*Comments:\s*(\d+)/i;
const DISCUSSION_LABEL = /^Comments URL:\s*/i;
/** The whole address, nothing before or after it: it becomes a link. */
const DISCUSSION_URL = /^https:\/\/news\.ycombinator\.com\/item\?id=\d+$/;

function countFrom(text: string, pattern: RegExp): number | null {
	const match = pattern.exec(text);
	return match ? Number(match[1]) : null;
}

/** The last such line only: Hacker News adds its lines at the end, the author's text is above. */
function discussionFrom(lines: string[]): string | null {
	const line = lines.filter((l) => DISCUSSION_LABEL.test(l)).at(-1);
	const url = line?.replace(DISCUSSION_LABEL, "") ?? "";
	return DISCUSSION_URL.test(url) ? url : null;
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
	const text = doc.body.textContent ?? "";
	const lines = text
		.split("\n")
		.map((line) => line.replace(/\s+/g, " ").trim());
	const prose = lines
		.filter((line) => line && !SERVICE_LINE.test(line))
		.join(" ");
	return {
		excerpt: prose ? clampText(prose, EXCERPT_MAX) : null,
		points: countFrom(text, POINTS),
		comments: countFrom(text, COMMENTS),
		discussionUrl: discussionFrom(lines),
	};
}
