import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { downloadBlob } from "@/lib/download";
import {
	fetchStatsExport,
	type StatsExport,
	type StatsQuery,
	statsFileName,
} from "../api";

type ExportCallbacks = {
	/** Whether the page still shows the filters this export was pressed with. */
	isCurrent: (q: StatsQuery) => boolean;
	onDone: (result: StatsExport) => void;
	onFailed: (error: unknown) => void;
};

/**
 * The CSV export of the stats query. The file is saved even if the filters changed or the page
 * was left meanwhile (the user asked for it; its name comes from the pressed query), but its
 * notices are shown only under the filters it was pressed with. Mutations are not retried
 * (`lib/query.ts`), so a 429 or 503 is never sent twice.
 */
export function useStatsExport({
	isCurrent,
	onDone,
	onFailed,
}: ExportCallbacks) {
	// Set at the press itself: `isPending` reaches the page one render later, and a fast double
	// click must not send two requests in between
	const runningRef = useRef(false);
	const mutation = useMutation({
		mutationFn: fetchStatsExport,
		// Offline, a paused mutation would keep the button busy until the network came back;
		// the request fails at once instead and says why
		networkMode: "always",
		// Hook-level callbacks run after unmount too; the ones passed to `mutate` do not
		onSuccess: (result, q) => downloadBlob(result.blob, statsFileName(q)),
		onSettled: () => {
			runningRef.current = false;
		},
	});

	/** Starts the export; `false` when one is already running and this press is ignored. */
	function exportStats(q: StatsQuery): boolean {
		if (runningRef.current) return false;
		runningRef.current = true;
		mutation.mutate(q, {
			onSuccess: (result) => {
				if (isCurrent(q)) onDone(result);
			},
			onError: (error) => {
				if (isCurrent(q)) onFailed(error);
			},
		});
		return true;
	}

	return { exportStats, exporting: mutation.isPending };
}
