import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { formatFullDate } from "@/lib/format";
import { DATE_RANGE_TEXT, DateRangePicker } from "./DateRangePicker";

/** 1 December 2026 is a Tuesday. */
const TUESDAY_FIRST = "2026-12-01";
const MONDAY_FIRST_ORDER = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const TUESDAY_COLUMN = 1;

const dateButton = () => screen.getByRole("button", { name: /^Dates \(UTC\)/ });

function openCalendar(
	onChange: (from: string, to: string) => void = () => {},
): HTMLElement {
	render(
		<>
			<DateRangePicker
				from={TUESDAY_FIRST}
				to={TUESDAY_FIRST}
				onChange={onChange}
				describedBy="range-note"
			/>
			<button type="button">Outside</button>
		</>,
	);
	fireEvent.click(dateButton());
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

describe("DateRangePicker focus", () => {
	/** Presses a button of the calendar as a keyboard does: focus first, then the click. */
	function press(dialog: HTMLElement, name: string): void {
		const button = within(dialog).getByRole("button", { name });
		button.focus();
		fireEvent.click(button);
	}

	it.each([
		{ name: DATE_RANGE_TEXT.last7, changes: 1 },
		{ name: DATE_RANGE_TEXT.apply, changes: 1 },
		{ name: DATE_RANGE_TEXT.cancel, changes: 0 },
	])("returns to the date button after «$name»", ({ name, changes }) => {
		const onChange = vi.fn();
		const dialog = openCalendar(onChange);

		press(dialog, name);

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(dateButton()).toHaveFocus();
		expect(onChange).toHaveBeenCalledTimes(changes);
	});

	it("returns to the date button after Escape", () => {
		const dialog = openCalendar();
		within(dialog).getByRole("button", { name: DATE_RANGE_TEXT.apply }).focus();

		fireEvent.keyDown(document, { key: "Escape" });

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(dateButton()).toHaveFocus();
	});

	it("is not pulled back by a click outside", () => {
		openCalendar();
		const outside = screen.getByRole("button", { name: "Outside" });

		// The browser's order: the press closes the calendar, then the pressed button takes focus
		const focusDateButton = vi.spyOn(dateButton(), "focus");
		fireEvent.mouseDown(outside);
		outside.focus();
		fireEvent.click(outside);

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(outside).toHaveFocus();
		expect(focusDateButton).not.toHaveBeenCalled();
	});
});
