/** Texts of the Home feed (the page, its header and its states). */
export const FEED_TEXT = {
	title: "Latest news",
	loading: "Loading news...",
	wakeUp: "Waking up the news server (free hosting, up to a minute)…",
	readMore: "Read more",
	latest: "Latest",
	topStory: "Top story",
	errorTitle: "Couldn’t load the news",
	errorBody: "The news server did not answer. It may still be waking up.",
	malformedBody:
		"The news server sent an answer we could not read. Try again in a moment.",
	refreshFailed:
		"Could not refresh the news. These stories may be out of date.",
	refreshOffline:
		"You are offline. The news refreshes when the connection is back.",
	retry: "Try again",
	retrying: "Trying again…",
	emptyTitle: "Nothing here yet",
	emptyBody: "Check back later for new stories",
	refresh: "Refresh",
	points: "points",
	comments: "comments",
} as const;
