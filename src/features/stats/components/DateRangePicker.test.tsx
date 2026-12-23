import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { formatFullDate } from "@/lib/format";
import { DATE_RANGE_TEXT, DateRangePicker } from "./DateRangePicker";

/** 1 December 2026 is a Tuesday. */
const TUESDAY_FIRST = "2026-12-01";
const MONDAY_FIRST_ORDER = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const TUESDAY_COLUMN = 1;

function openCalendar(): HTMLElement {
	render(
		<DateRangePicker
			from={TUESDAY_FIRST}
			to={TUESDAY_FIRST}
			onChange={() => {}}
			describedBy="range-note"
		/>,
	);
	fireEvent.click(
		screen.getByRole("button", {
			name: /^Dates \(UTC\)/,
		}),
	);
	return screen.getByRole("dialog", { name: DATE_RANGE_TEXT.dialog });
}

describe("DateRangePicker month grid", () => {
	it("starts the week on Monday and puts each day under its weekday", () => {
		const dialog = openCalendar();

		const header = within(dialog).getByText(
			MONDAY_FIRST_ORDER[0],
		).parentElement;
		expect(Array.from(header?.children ?? [], (c) => c.textContent)).toEqual(
			MONDAY_FIRST_ORDER,
		);

		const firstDay = within(dialog).getByRole("button", {
			name: formatFullDate(TUESDAY_FIRST) ?? TUESDAY_FIRST,
		});
		const cells = Array.from(firstDay.parentElement?.children ?? []);
		expect(cells.indexOf(firstDay)).toBe(TUESDAY_COLUMN);
	});
});
