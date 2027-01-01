import { useMemo, useState } from "react";
import { PHONE_QUERY, useMediaQuery } from "@/lib/useMediaQuery";
import { type StatsQuery, statsQueryKey } from "../api";
import { newestFirst } from "../utils/newestFirst";
import {
	BLOCK_ROWS,
	blockOf,
	clampToBlock,
	DEFAULT_PAGE_SIZE,
	lastPageIndex,
	PHONE_PAGE_SIZE,
} from "../utils/statsBlock";
import { useStatsQuery } from "./useStatsQuery";

/**
 * The table's rows and its page. A page belongs to the filters it was opened under: new filters
 * start at page 1. While new rows are on their way the old ones stay, on the page they were on.
 */
export function useStatsRows(q: StatsQuery) {
	const filtersKey = statsQueryKey(q);
	const isPhone = useMediaQuery(PHONE_QUERY);
	/** The reader's own choice counts on every screen. */
	const [chosenSize, setChosenSize] = useState<number | null>(null);
	const pageSize =
		chosenSize ?? (isPhone ? PHONE_PAGE_SIZE : DEFAULT_PAGE_SIZE);
	/**
	 * `filtersKey: null`: the page of old rows, still on screen after the filters changed.
	 * `size`: the page size `index` was counted with.
	 */
	const [page, setPage] = useState<{
		filtersKey: string | null;
		index: number;
		size: number;
	}>({ filtersKey, index: 0, size: pageSize });
	// The first row on screen stays on screen when the size changes, also by turning a phone
	const openIndex = Math.floor((page.index * page.size) / pageSize);
	const sameFilters = page.filtersKey === filtersKey;
	const wanted = sameFilters ? openIndex : 0;
	const block = blockOf(wanted, pageSize);

	const { data, waiting, isLoading, error, isFetching, isPaused, refetch } =
		useStatsQuery(q, block);

	const requestKey = `${filtersKey}|${block}`;
	const [rowsKey, setRowsKey] = useState(requestKey);
	if (!waiting && rowsKey !== requestKey) setRowsKey(requestKey);

	let shownIndex = openIndex;
	if (data && !waiting) {
		// Rows may have been deleted since the last page was counted: show the last one there is
		const index = Math.min(wanted, lastPageIndex(data.totalRows, pageSize));
		// Set while rendering, so a page past the end is never painted
		if (!sameFilters || index !== openIndex)
			setPage({ filtersKey, index, size: pageSize });
		// The caller must not see the old page beside the new rows, even in this render
		shownIndex = index;
	} else if (!sameFilters && page.filtersKey !== null) {
		// Even if the reader comes back to those filters, they start at page 1
		setPage({ ...page, filtersKey: null });
	}

	// One block of many, turned over, would pass for the newest rows of them all
	const tableRows = useMemo(() => {
		if (!data) return [];
		return data.totalRows <= BLOCK_ROWS ? newestFirst(data.rows) : data.rows;
	}, [data]);

	return {
		data,
		/** The rows in the order the table shows them; `data` keeps the order of the file. */
		tableRows,
		waiting,
		isLoading,
		error,
		isFetching,
		/** The request waits for the network. */
		isPaused,
		refetch,
		/** The request on screen or on its way; a retry and its messages belong to it. */
		requestKey,
		/** The request the rows on screen answer: the old one while new rows are on their way. */
		rowsKey,
		pageSize,
		/** The page the loaded rows show, over all rows. */
		pageIndex: data ? clampToBlock(shownIndex, pageSize, data.block) : wanted,
		/** The next rows were asked for with Next or Previous, not by new filters. */
		turningPage: Boolean(data) && waiting && sameFilters,
		goToPage(index: number): void {
			if (!waiting) setPage({ filtersKey, index, size: pageSize });
		},
		setPageSize: setChosenSize,
	};
}
