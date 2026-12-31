import { formatFullCount } from "@/lib/format";
import { BLOCK_ROWS } from "../utils/statsBlock";

const COPY_TEXT = {
	done: "CSV copied to the clipboard.",
	part: (first: number, last: number, total: number) =>
		`Copied rows ${formatFullCount(first)}–${formatFullCount(last)} of ${formatFullCount(total)}.`,
} as const;

export const COPY_FAILED = "The clipboard is not available here.";

/** Names the rows when the copy is not all of them: only the loaded block can be copied. */
export function copiedText(
	copied: number,
	totalRows: number,
	block = 1,
): string {
	if (copied >= totalRows) return COPY_TEXT.done;
	const first = (block - 1) * BLOCK_ROWS + 1;
	return COPY_TEXT.part(first, first + copied - 1, totalRows);
}

/** The CSV export's lines; a failure reuses the page's one message per situation. */
export const EXPORT_NOTICE = {
	preparing: "Preparing the CSV…",
	done: "CSV downloaded.",
	part: (saved: number, total: number) =>
		`CSV has the first ${formatFullCount(saved)} of ${formatFullCount(total)} rows.`,
	// The reason is a sentence of its own elsewhere; after the colon it goes on in lower case.
	// Every reason starts with an ordinary word (`STATS_ERROR_TEXT`), never a name
	failed: (reason: string) =>
		`CSV not downloaded: ${reason.charAt(0).toLowerCase()}${reason.slice(1)}`,
} as const;
