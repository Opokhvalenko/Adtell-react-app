/** A short plain-text teaser: about two lines of a card. */
export const EXCERPT_MAX = 160;

export type FeedContentSummary = {
	excerpt: string | null;
	points: number | null;
	comments: number | null;
};

// Hacker News RSS puts these service lines into every item's content
const SERVICE_LINE = /^(Article URL|Comments URL|Points|# Comments):/i;
const POINTS = /Points:\s*(\d+)/i;
const COMMENTS = /#\s*Comments:\s*(\d+)/i;

function countFrom(text: string, pattern: RegExp): number | null {
	const match = pattern.exec(text);
	return match ? Number(match[1]) : null;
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
 * nothing loads) and returns a teaser plus the Hacker News points and comment counts.
 */
export function summarizeFeedContent(
	html: string | null | undefined,
): FeedContentSummary {
	if (!html) return { excerpt: null, points: null, comments: null };
	const doc = new DOMParser().parseFromString(html, "text/html");
	// Code is not text: drop it before reading
	for (const el of doc.querySelectorAll("script, style, noscript, template"))
		el.remove();
	// Block elements become line breaks, so service lines stay separate
	for (const el of doc.querySelectorAll("p, br, li, div")) el.append("\n");
	const text = doc.body.textContent ?? "";
	const prose = text
		.split("\n")
		.map((line) => line.replace(/\s+/g, " ").trim())
		.filter((line) => line && !SERVICE_LINE.test(line))
		.join(" ");
	return {
		excerpt: prose ? clampText(prose, EXCERPT_MAX) : null,
		points: countFrom(text, POINTS),
		comments: countFrom(text, COMMENTS),
	};
}
