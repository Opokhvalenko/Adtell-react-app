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
	/** Above the cards while one ad is chosen. */
	onlyAd: (ad: string) => `Only the ad «${ad}»`,
	showAllAds: "Show all ads",
	/** Above the cards: the filters themselves stand below the chart. */
	noneOn: "All events of these dates.",
	countOn: (count: number) =>
		count === 1 ? "1 filter is on." : `${count} filters are on.`,
	/** Above the cards when they have no numbers; the table below says why. */
	totalsFailed: "The totals did not load.",
	noMatch: "No events match these filters.",
} as const;
