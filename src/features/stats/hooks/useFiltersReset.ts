import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { StatsFilters } from "../types";
import type { ViewChange } from "./useStatsView";

/** Every filter by name, so a new one cannot be forgotten here. */
const NO_FILTERS: Record<keyof StatsFilters, undefined> = {
	event: undefined,
	adapter: undefined,
	creativeId: undefined,
	cpmMin: undefined,
	cpmMax: undefined,
};

/** «Reset filters»: takes away the filters and the typed text; dates and grouping stay. */
export function useFiltersReset(changeView: (changed: ViewChange) => void) {
	const [resetCount, setResetCount] = useState(0);
	const firstFilterRef = useRef<HTMLSelectElement>(null);
	const phoneButtonRef = useRef<HTMLButtonElement>(null);

	function clearFilters(): void {
		// Both at once: a field that loses the focus below applies its text, which must be empty by then
		flushSync(() => setResetCount((count) => count + 1));
		changeView({ filters: NO_FILTERS });
	}
	function resetFilters(): void {
		clearFilters();
		// The pressed button goes away
		firstFilterRef.current?.focus();
		// The closed filters of a phone cannot take the focus
		if (document.activeElement !== firstFilterRef.current)
			phoneButtonRef.current?.focus();
	}

	return {
		/** Grows with every reset: text not applied yet is not in the view, so its fields watch this. */
		resetCount,
		firstFilterRef,
		phoneButtonRef,
		/** Without moving the focus: for a button that stands far from the fields. */
		clearFilters,
		resetFilters,
	};
}
