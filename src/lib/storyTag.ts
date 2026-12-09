/** Hacker News post kinds that start the title, e.g. "Show HN: My app". */
const STORY_TAGS = ["Show HN", "Ask HN", "Launch HN", "Tell HN"] as const;

export type StoryTag = (typeof STORY_TAGS)[number];

/** Splits "Show HN: My app" into the tag and the rest of the title; other titles stay as they are. */
export function splitStoryTag(title: string): {
	tag: StoryTag | null;
	title: string;
} {
	for (const tag of STORY_TAGS) {
		const prefix = `${tag}:`;
		if (title.toLowerCase().startsWith(prefix.toLowerCase())) {
			const rest = title.slice(prefix.length).trim();
			// A bare "Show HN:" keeps its text, so the heading is never empty
			return rest ? { tag, title: rest } : { tag: null, title };
		}
	}
	return { tag: null, title };
}
