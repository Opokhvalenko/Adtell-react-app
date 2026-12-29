import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { lastPageIndex, PAGE_SIZES } from "../utils/statsBlock";
import { pageRangeLabel } from "../utils/summary";
import { UpdatingSign } from "./UpdatingSign";

export const PAGER_TEXT = {
	rows: "Rows",
	previous: "Previous page",
	next: "Next page",
} as const;

type Props = {
	/** The page on screen, over all rows, from 0. */
	pageIndex: number;
	pageSize: number;
	/** All rows the filters match; 0 while the table shows a message instead of rows. */
	totalRows: number;
	/** New rows are on their way: Next and Previous wait, and keep the focus. */
	waiting: boolean;
	/** An error row is shown instead of rows: the button that asked for them keeps the focus. */
	failed: boolean;
	/** They were asked for here, so the sign shows here. */
	turningPage: boolean;
	onPage: (index: number) => void;
	onPageSize: (size: number) => void;
};

/** Rows per page, «26–50 of 140», Previous and Next. */
export function TablePager({
	pageIndex,
	pageSize,
	totalRows,
	waiting,
	failed,
	turningPage,
	onPage,
	onPageSize,
}: Props) {
	const pageSizeId = useId();
	const [pressed, setPressed] = useState<string | null>(null);
	const steps = [
		{
			label: PAGER_TEXT.previous,
			Icon: ChevronLeft,
			target: pageIndex - 1,
			off: totalRows === 0 || pageIndex === 0,
		},
		{
			label: PAGER_TEXT.next,
			Icon: ChevronRight,
			target: pageIndex + 1,
			off: pageIndex >= lastPageIndex(totalRows, pageSize),
		},
	];

	return (
		<div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2.5 text-sm">
			<div className="flex items-center gap-2">
				<label htmlFor={pageSizeId} className="text-muted">
					{PAGER_TEXT.rows}
				</label>
				<select
					id={pageSizeId}
					className="h-8 pointer-coarse:h-11 min-w-16 rounded-control border border-control bg-surface py-0 pl-2 pr-8 text-sm tabular-nums text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
					value={pageSize}
					onChange={(e) => onPageSize(Number(e.target.value))}
				>
					{PAGE_SIZES.map((n) => (
						<option key={n} value={n}>
							{n}
						</option>
					))}
				</select>
			</div>

			<div className="flex flex-wrap items-center gap-3">
				{turningPage && <UpdatingSign />}
				<span className="whitespace-nowrap tabular-nums text-muted">
					{pageRangeLabel(pageIndex, pageSize, totalRows)}
				</span>
				<div className="flex items-center gap-1">
					{steps.map(({ label, Icon, target, off }) => (
						<button
							key={label}
							type="button"
							onClick={() => {
								if (waiting || off) return;
								setPressed(label);
								onPage(target);
							}}
							disabled={off && !(failed && pressed === label)}
							aria-disabled={waiting || off || undefined}
							aria-label={label}
							className="flex size-8 pointer-coarse:size-11 items-center justify-center rounded-control border border-border bg-surface text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
						>
							<Icon aria-hidden="true" className="size-4" />
						</button>
					))}
				</div>
			</div>
		</div>
	);
}
