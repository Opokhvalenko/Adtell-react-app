import { GROUP_LABELS } from "../constants/eventNames";

export const FILTER_TEXT = {
	event: GROUP_LABELS.event,
	adapter: GROUP_LABELS.adapter,
	creativeId: GROUP_LABELS.creativeId,
	all: "All",
	any: "Any",
	/** The table shows names, but only the whole ID finds an ad. */
	exactId: "Exact ID",
	/** Beside typed text that is not applied yet. */
	pressEnter: "Press Enter or leave the field to apply.",
	reset: "Reset filters",
	/** Under the title while one ad is chosen. */
	onlyAd: (ad: string) => `Only the ad «${ad}»`,
	showAllAds: "Show all ads",
	noMatch: "No events match these filters.",
} as const;
