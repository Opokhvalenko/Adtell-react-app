import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { downloadBlob } from "@/lib/download";
import { useAuth } from "@/store/auth";
import { fetchStats, type StatsQuery, statsFileName } from "../api";
import type { StatsBlock } from "../types";
import { type CsvView, statsCsv } from "../utils/statsCsv";
import { NO_NAMES } from "./useAdNames";
import { statsBlockKey } from "./useStatsQuery";

/** Excel reads Cyrillic only after a byte order mark, and wants CRLF. */
const BOM = "\uFEFF";
const CRLF = "\r\n";
const CSV_TYPE = "text/csv;charset=utf-8";
const FIRST_BLOCK = 1;

type StatsExport = {
	/** The request of the table; its first thousand rows are the file. */
	query: StatsQuery;
	view: CsvView;
	/** How many rows the table has; the first thousand in memory may be of an older count. */
	totalRows: number;
	/** The filters and metrics on screen at the press. */
	shownKey: string;
};

/** With the account that pressed: the names of its ads are in `view`. */
type PressedExport = StatsExport & { userId: string | null };

type ExportCallbacks = {
	/** Whether the page still shows the filters this export was pressed with. */
	isCurrent: (shownKey: string) => boolean;
	onDone: (block: StatsBlock) => void;
	onFailed: (error: unknown) => void;
};

/**
 * The CSV file of the table's first thousand rows. They are nearly always in memory; they are
 * asked for only if the reader is further on and they are gone or outdated. The file is
 * saved even if the filters changed or the page was left meanwhile, but its notices are shown
 * only under the filters it was pressed with. Mutations are not retried (`lib/query.ts`), so a
 * 429 or 503 is never sent twice.
 */
export function useStatsExport({
	isCurrent,
	onDone,
	onFailed,
}: ExportCallbacks) {
	const client = useQueryClient();
	// Set at the press itself: `isPending` reaches the page one render later, and a fast double
	// click must not ask for the rows twice in between
	const runningRef = useRef(false);
	const mutation = useMutation({
		// Not `fetchQuery`: its failure would show as the table's own error on the way back there
		mutationFn: async ({ query, totalRows }: PressedExport) => {
			const loaded = client.getQueryData<StatsBlock>(
				statsBlockKey(query, FIRST_BLOCK),
			);
			return loaded?.totalRows === totalRows
				? loaded
				: fetchStats(query, FIRST_BLOCK);
		},
		// Offline, a paused mutation would keep the button busy until the network came back;
		// the request fails at once instead and says why
		networkMode: "always",
		// Hook-level callbacks run after unmount too; the ones passed to `mutate` do not
		onSuccess: ({ rows }, { query, view, userId }) => {
			// Another account may have signed in meanwhile: the names are not theirs to see
			const sameUser = useAuth.getState().userId === userId;
			const adNames = sameUser ? view.adNames : NO_NAMES;
			const text = statsCsv(rows, { ...view, adNames }, CRLF);
			downloadBlob(
				new Blob([BOM, text], { type: CSV_TYPE }),
				statsFileName(query),
			);
		},
		onSettled: () => {
			runningRef.current = false;
		},
	});

	/** Starts the export; `false` when one is already running and this press is ignored. */
	function exportStats(pressed: StatsExport): boolean {
		if (runningRef.current) return false;
		runningRef.current = true;
		const { userId } = useAuth.getState();
		mutation.mutate(
			{ ...pressed, userId },
			{
				onSuccess: (block) => {
					if (isCurrent(pressed.shownKey)) onDone(block);
				},
				onError: (error) => {
					if (isCurrent(pressed.shownKey)) onFailed(error);
				},
			},
		);
		return true;
	}

	return { exportStats, exporting: mutation.isPending };
}
