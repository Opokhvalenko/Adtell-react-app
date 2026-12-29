import { useState } from "react";
import { type StatsQuery, statsQueryKey } from "../api";
import {
	blockOf,
	clampToBlock,
	lastPageIndex,
	PAGE_SIZES,
} from "../utils/statsBlock";
import { useStatsQuery } from "./useStatsQuery";

const [DEFAULT_PAGE_SIZE] = PAGE_SIZES;

/**
 * The table's rows and its page. A page belongs to the filters it was opened under: new filters
 * start at page 1. While new rows are on their way the old ones stay, on the page they were on.
 */
export function useStatsRows(q: StatsQuery) {
	const filtersKey = statsQueryKey(q);
	const [pageSize, setSize] = useState<number>(DEFAULT_PAGE_SIZE);
	/** `filtersKey: null`: the page of old rows, still on screen after the filters changed. */
	const [page, setPage] = useState<{
		filtersKey: string | null;
		index: number;
	}>({ filtersKey, index: 0 });
	const sameFilters = page.filtersKey === filtersKey;
	const wanted = sameFilters ? page.index : 0;
	const block = blockOf(wanted, pageSize);

	const { data, waiting, isLoading, error, isFetching, refetch } =
		useStatsQuery(q, block);

	const requestKey = `${filtersKey}|${block}`;
	const [rowsKey, setRowsKey] = useState(requestKey);
	if (!waiting && rowsKey !== requestKey) setRowsKey(requestKey);

	if (data && !waiting) {
		// Rows may have been deleted since the last page was counted: show the last one there is
		const index = Math.min(wanted, lastPageIndex(data.totalRows, pageSize));
		// Set while rendering, so a page past the end is never painted
		if (!sameFilters || index !== page.index) setPage({ filtersKey, index });
	} else if (!sameFilters && page.filtersKey !== null) {
		// Even if the reader comes back to those filters, they start at page 1
		setPage({ filtersKey: null, index: page.index });
	}

	return {
		data,
		waiting,
		isLoading,
		error,
		isFetching,
		refetch,
		/** The request on screen or on its way; a retry and its messages belong to it. */
		requestKey,
		/** The request the rows on screen answer: the old one while new rows are on their way. */
		rowsKey,
		pageSize,
		/** The page the loaded rows show, over all rows. */
		pageIndex: data ? clampToBlock(page.index, pageSize, data.block) : wanted,
		/** The next rows were asked for with Next or Previous, not by new filters. */
		turningPage: Boolean(data) && waiting && sameFilters,
		goToPage(index: number): void {
			if (!waiting) setPage({ filtersKey, index });
		},
		/** The first row on screen stays on screen. */
		setPageSize(size: number): void {
			setPage((p) => ({
				...p,
				index: Math.floor((p.index * pageSize) / size),
			}));
			setSize(size);
		},
	};
}
