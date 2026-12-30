import { GROUP_LABELS } from "../constants/eventNames";

export const FILTER_TEXT = {
	event: GROUP_LABELS.event,
	adapter: GROUP_LABELS.adapter,
	creativeId: GROUP_LABELS.creativeId,
	all: "All",
	any: "Any",
	/** Beside typed text that is not applied yet. */
	pressEnter: "Press Enter to apply.",
	reset: "Reset filters",
	noMatch: "No events match these filters.",
} as const;
