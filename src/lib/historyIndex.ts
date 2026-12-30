/** This entry's place in the tab's history, as the router numbers it; `null` when it is missing. */
export function historyIndex(): number | null {
	const idx: unknown = window.history.state?.idx;
	return typeof idx === "number" ? idx : null;
}
