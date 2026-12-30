/**
 * The feed's own number in the tab's history, as `StoryLink` passes it on in router state.
 * History state can hold anything, so it is checked.
 */
export function readFeedEntry(state: unknown): number | null {
	if (typeof state !== "object" || state === null) return null;
	if (!("feedEntry" in state)) return null;
	const { feedEntry } = state;
	return typeof feedEntry === "number" &&
		Number.isInteger(feedEntry) &&
		feedEntry >= 0
		? feedEntry
		: null;
}

/** How many entries back the feed is, 0 when it is already the current one; `null`: not known. */
export function stepsToFeed(
	feedEntry: number | null,
	current: number | null,
): number | null {
	if (feedEntry === null || current === null) return null;
	return current >= feedEntry ? current - feedEntry : null;
}
