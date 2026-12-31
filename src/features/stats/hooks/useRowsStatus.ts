import { useState } from "react";
import { STATUS_TEXT } from "../components/tableText";
import { pageRangeLabel } from "../utils/summary";

type RequestState = {
	/** Other filters, dates or grouping were chosen and are not asked for yet. */
	settling: boolean;
	/** An error is shown instead of rows; its own alert reads it out. */
	failed: boolean;
	/** The rows on screen are the ones asked for. */
	ready: boolean;
	/** A request is running, also for rows that are shown from memory meanwhile. */
	isFetching: boolean;
};
type ShownPage = {
	totalRows: number;
	pageIndex: number;
	pageSize: number;
};

/**
 * The line a screen reader reads out when the rows change. Empty until something is chosen and
 * while new rows load, so two answers with the same number of rows are both read.
 */
export function useRowsStatus(
	{ settling, failed, ready, isFetching }: RequestState,
	{ totalRows, pageIndex, pageSize }: ShownPage,
): string {
	const page = `${pageIndex}|${pageSize}`;
	const [said, setSaid] = useState({
		text: "",
		page,
		/** The next rows answer a new choice or come after an error. */
		isNew: false,
	});

	// Set while rendering, so the line never speaks of rows that are not on screen
	if (!ready) {
		const isNew = said.isNew || settling || failed;
		if (said.text || isNew !== said.isNew)
			setSaid({ ...said, text: "", isNew });
	} else if (said.isNew) {
		// Remembered rows may be out of date: their number is not said, the new one is
		if (!isFetching)
			setSaid({ text: STATUS_TEXT.updated(totalRows), page, isNew: false });
	} else if (page !== said.page) {
		const range = pageRangeLabel(pageIndex, pageSize, totalRows);
		setSaid({ text: STATUS_TEXT.page(range), page, isNew: false });
	}
	return said.text;
}
