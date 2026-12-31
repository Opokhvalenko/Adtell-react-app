import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { StatsFilters } from "../types";
import {
	readStatsView,
	type StatsView,
	statsViewSearch,
} from "../utils/statsView";
import { useDebouncedValue } from "./useDebouncedValue";

/** Quick choices make one request, not one each (rate limit). */
const CHOICE_DEBOUNCE_MS = 400;

/** The parts of the view to change; of the filters only the named ones, `undefined` takes one away. */
export type ViewChange = Partial<Omit<StatsView, "filters">> & {
	filters?: StatsFilters;
};

/** The view of Statistics. The address is the only place it is kept: Back undoes the last choice. */
export function useStatsView() {
	const location = useLocation();
	const navigate = useNavigate();
	// By the history entry, not by the text: plain `/stats` keeps its days past UTC midnight, and
	// the reader's next choice writes them into the address
	const view = useMemo(() => readStatsView(location.search), [location]);

	function changeView(changed: ViewChange): void {
		const next: StatsView = {
			...view,
			...changed,
			filters: { ...view.filters, ...changed.filters },
		};
		const search = statsViewSearch(next);
		// Leaving a field applies it again: that must not add an entry Back has to undo
		if (search === statsViewSearch(view)) return;
		// At once, not in a transition: a quick second choice must start from this one
		navigate({ search }, { preventScrollReset: true, flushSync: true });
	}

	return {
		/** The choices on screen; the requests follow `applied`. */
		view,
		applied: useDebouncedValue(view, CHOICE_DEBOUNCE_MS),
		changeView,
	};
}
