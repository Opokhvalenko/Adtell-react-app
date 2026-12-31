import {
	type Column,
	type ColumnSort,
	flexRender,
	type Table,
} from "@tanstack/react-table";
import { type ReactNode, useId } from "react";
import type { StatRow } from "../types";
import { FIELD, FIELD_LABEL } from "./fieldStyles";

export const SORT_TEXT = {
	label: "Sort by",
	/** The order the rows come in: by Day or Hour, newest first while all of them are loaded. */
	none: "Default order",
} as const;

type Props = {
	table: Table<StatRow>;
	/** The shown numbers; the other columns are group values. */
	metricIds: ReadonlySet<string>;
	/** A column with the direction it is sorted in. */
	sortOf: (id: string) => ColumnSort;
	sortable: boolean;
	/** The line that says why sorting is off. */
	sortHintId: string;
	/** Loading, error or no data, in place of the cards. */
	message: ReactNode;
};

function headerOf(column: Column<StatRow>): string {
	const { header } = column.columnDef;
	return typeof header === "string" ? header : column.id;
}

/** The rows of the Stats table on a phone: a card each, sorted by a list instead of headers. */
export function StatsCards({
	table,
	metricIds,
	sortOf,
	sortable,
	sortHintId,
	message,
}: Props) {
	const sortId = useId();

	function sortBy(id: string) {
		table.setSorting(id === "" ? [] : [sortOf(id)]);
	}

	return (
		<>
			<div className="border-b border-border px-3 py-2.5">
				<label htmlFor={sortId} className={FIELD_LABEL}>
					{SORT_TEXT.label}
				</label>
				<select
					id={sortId}
					className={`${FIELD} pr-8 aria-disabled:cursor-not-allowed aria-disabled:opacity-60`}
					aria-disabled={!sortable || undefined}
					aria-describedby={sortable ? undefined : sortHintId}
					value={table.getState().sorting[0]?.id ?? ""}
					onChange={(e) => sortBy(e.target.value)}
				>
					<option value="">{SORT_TEXT.none}</option>
					{/* `aria-disabled` does not stop a list from opening: it then has no other order */}
					{sortable &&
						table.getAllLeafColumns().map((column) => (
							<option key={column.id} value={column.id}>
								{headerOf(column)}
							</option>
						))}
				</select>
			</div>
			{message ? (
				<div className="p-4 text-sm">{message}</div>
			) : (
				// biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role of an unstyled list
				<ul role="list" className="divide-y divide-border">
					{table.getRowModel().rows.map((row) => (
						<li key={row.id} className="p-3">
							<dl className="flex flex-wrap gap-x-3 gap-y-1.5 text-sm">
								{row.getVisibleCells().map(({ id, column, getContext }) => {
									const isMetric = metricIds.has(column.id);
									return (
										<div
											key={id}
											// Numbers stand two in a line, on a wide phone all in one; one too long for its part goes to the next (no `min-w-0`)
											className={
												isMetric
													? "flex-1 basis-2/5 @md:basis-16"
													: "flex min-w-0 basis-full items-baseline justify-between gap-4"
											}
										>
											<dt className="shrink-0 text-xs text-muted">
												{headerOf(column)}
											</dt>
											<dd
												className={
													isMetric
														? "font-medium text-fg"
														: "min-w-0 text-right text-fg wrap-anywhere"
												}
											>
												{flexRender(column.columnDef.cell, getContext())}
											</dd>
										</div>
									);
								})}
							</dl>
						</li>
					))}
				</ul>
			)}
		</>
	);
}
