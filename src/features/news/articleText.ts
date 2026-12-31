/** Texts of the story page (the page and its states). */
export const ARTICLE_TEXT = {
	defaultTitle: "Untitled story",
	/** The heading when the story could not be loaded and no title is known */
	unavailableTitle: "Story unavailable",
	loading: "Loading…",
	back: "Back to feed",
	original: "Open original",
	discussion: "Discussion on Hacker News",
	next: "Next stories",
	retry: "Try again",
	retrying: "Trying again…",
	empty: "This story has no text we can show here.",
	emptyHint: "Open the original to read it.",
	/** Read after the picture's own text, in the link to it */
	fullPicture: "(open the picture at full size)",
	/** The name of a code block that scrolls sideways */
	codeBlock: "Code sample",
	/** The name of a table without a caption that scrolls sideways */
	table: "Table",
} as const;
