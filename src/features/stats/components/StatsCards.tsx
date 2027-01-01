import {
	type Cell,
	type Column,
	type ColumnSort,
	flexRender,
	type Table,
} from "@tanstack/react-table";
import { type ReactNode, type RefObject, useId } from "react";
import type { StatRow } from "../types";
import { FIELD, FIELD_LABEL } from "./fieldStyles";
import { TABLE_TEXT } from "./tableText";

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
	/** Loading, error or no data, in place of the rows. */
	message: ReactNode;
	listRef: RefObject<HTMLUListElement | null>;
};

function headerOf(column: Column<StatRow>): string {
	const { header } = column.columnDef;
	return typeof header === "string" ? header : column.id;
}

/** All numbers of a row in one line; the totals above have the full names with the currency. */
const SHORT_NAMES: Readonly<Record<string, string>> = {
	cpm: "CPM",
	cpmAvg: "eCPM",
	revenue: "Rev.",
};
const shortName = (column: Column<StatRow>) =>
	SHORT_NAMES[column.id] ?? headerOf(column);

type RowCell = Cell<StatRow, unknown>;

/** «31 Dec 2026 · Bid won · AdTell ad». The values speak for themselves, a price or a «—» does not. */
function GroupValues({ cells }: { cells: RowCell[] }) {
	return (
		<dl className="flex flex-wrap gap-x-1.5 text-sm text-fg">
			{cells.map(({ id, column, getValue, getContext }) => {
				const value = getValue();
				const isNamed = typeof value === "number" || !value;
				return (
					<div
						key={id}
						className="flex min-w-0 gap-x-1.5 not-last:after:text-muted not-last:after:content-['·'/'']"
					>
						<dt className={isNamed ? "shrink-0 text-muted" : "sr-only"}>
							{shortName(column)}
						</dt>
						<dd className="min-w-0 font-medium wrap-anywhere">
							{flexRender(column.columnDef.cell, getContext())}
						</dd>
					</div>
				);
			})}
		</dl>
	);
}

/** One line of numbers with short names; a number too long for it goes to the next line. */
function Numbers({ cells }: { cells: RowCell[] }) {
	return (
		<dl className="flex flex-wrap gap-x-2 text-xs leading-5">
			{cells.map(({ id, column, getContext }) => (
				<div key={id} className="flex gap-x-1">
					<dt className="text-muted">{shortName(column)}</dt>
					<dd className="font-medium text-fg">
						{flexRender(column.columnDef.cell, getContext())}
					</dd>
				</div>
			))}
		</dl>
	);
}

/** The rows of the Stats table on a phone: two lines each, sorted by a list instead of headers. */
export function StatsCards({
	table,
	metricIds,
	sortOf,
	sortable,
	sortHintId,
	message,
	listRef,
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
				<ul
					ref={listRef}
					// biome-ignore lint/a11y/noRedundantRoles: Safari drops the list role of an unstyled list
					role="list"
					aria-label={TABLE_TEXT.rows}
					// Takes the focus after Next and Previous
					tabIndex={-1}
					className="scroll-mt-20 divide-y divide-border outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
				>
					{table.getRowModel().rows.map((row) => {
						const cells = row.getVisibleCells();
						const isNumber = (cell: RowCell) => metricIds.has(cell.column.id);
						return (
							<li key={row.id} className="px-3 py-2">
								<GroupValues cells={cells.filter((c) => !isNumber(c))} />
								<Numbers cells={cells.filter(isNumber)} />
							</li>
						);
					})}
				</ul>
			)}
		</>
	);
}
