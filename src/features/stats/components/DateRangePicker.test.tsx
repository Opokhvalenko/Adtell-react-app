import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatFullDate } from "@/lib/format";
import { addDays } from "../utils/dates";
import { DATE_RANGE_TEXT, DateRangePicker } from "./DateRangePicker";

/** 1 December 2026 is a Tuesday. */
const TUESDAY_FIRST = "2026-12-01";
const MONDAY_FIRST_ORDER = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const TUESDAY_COLUMN = 1;

/** 30 November to 7 December: the 8 days with all their events fall into two months. */
const TODAY = "2026-12-07";
const FIRST_FULL_DAY = "2026-11-30";
const OFFERED = Array.from({ length: 8 }, (_, i) => addDays(FIRST_FULL_DAY, i));

const setNow = (day: string, time = "12:00:00") =>
	vi.setSystemTime(new Date(`${day}T${time}Z`));

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	setNow(TODAY);
});
afterEach(() => vi.useRealTimers());

const dateButton = () => screen.getByRole("button", { name: /^Dates \(UTC\)/ });

function openCalendar(
	onChange: (from: string, to: string) => void = () => {},
	from = TUESDAY_FIRST,
	to = from,
): HTMLElement {
	render(
		<>
			<DateRangePicker
				from={from}
				to={to}
				onChange={onChange}
				describedBy="range-note"
			/>
			<button type="button">Outside</button>
		</>,
	);
	fireEvent.click(dateButton());
	return screen.getByRole("dialog", { name: DATE_RANGE_TEXT.dialog });
}

const inCalendar = () =>
	within(screen.getByRole("dialog", { name: DATE_RANGE_TEXT.dialog }));
const day = (ymd: string) =>
	inCalendar().getByRole("button", { name: formatFullDate(ymd) ?? ymd });
const button = (name: string) => inCalendar().getByRole("button", { name });
const dayButtons = () =>
	inCalendar().getAllByRole<HTMLButtonElement>("button", { name: /\d{4}$/ });
const enabledDays = () =>
	dayButtons()
		.filter((b) => !b.disabled)
		.map((b) => b.getAttribute("aria-label"));
const chosenDays = () =>
	dayButtons()
		.filter((b) => b.getAttribute("aria-pressed") === "true")
		.map((b) => b.getAttribute("aria-label"));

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

describe("DateRangePicker offers only days that still have all their events", () => {
	it("8 days over two months can be chosen, the day before them and tomorrow cannot", () => {
		openCalendar();
		const december = enabledDays();
		fireEvent.click(button(DATE_RANGE_TEXT.previousMonth));
		const november = enabledDays();

		expect([...november, ...december]).toEqual(OFFERED.map(formatFullDate));
		expect(day(addDays(FIRST_FULL_DAY, -1))).toBeDisabled();
		fireEvent.click(button(DATE_RANGE_TEXT.nextMonth));
		expect(day(addDays(TODAY, 1))).toBeDisabled();
	});

	it("the longest range is those 8 days, also when its end is picked first", () => {
		const onChange = vi.fn();
		openCalendar(onChange);
		fireEvent.click(day(TODAY));
		fireEvent.click(button(DATE_RANGE_TEXT.previousMonth));
		fireEvent.click(day(FIRST_FULL_DAY));
		fireEvent.click(button(DATE_RANGE_TEXT.apply));
		expect(onChange).toHaveBeenCalledExactlyOnceWith(FIRST_FULL_DAY, TODAY);
	});

	it("a third click starts a new range", () => {
		openCalendar();
		fireEvent.click(day("2026-12-02"));
		fireEvent.click(day("2026-12-04"));
		fireEvent.click(day("2026-12-06"));
		expect(chosenDays()).toEqual([formatFullDate("2026-12-06")]);
	});

	it("a month arrow with nowhere to go keeps the focus and does nothing", () => {
		openCalendar();
		const next = button(DATE_RANGE_TEXT.nextMonth);
		next.focus();
		fireEvent.click(next);
		expect(next).toHaveAttribute("aria-disabled", "true");
		// Not `disabled`: a browser takes the focus away from a disabled button
		expect(next).toBeEnabled();
		expect(inCalendar().getByText("December 2026")).toBeVisible();

		const previous = button(DATE_RANGE_TEXT.previousMonth);
		expect(previous).not.toHaveAttribute("aria-disabled");
		previous.focus();
		fireEvent.click(previous);
		expect(previous).toHaveFocus();
		expect(previous).toHaveAttribute("aria-disabled", "true");
		expect(next).not.toHaveAttribute("aria-disabled");
		fireEvent.click(previous);
		expect(inCalendar().getByText("November 2026")).toBeVisible();
	});

	it.each([
		{ name: DATE_RANGE_TEXT.today, from: TODAY, to: TODAY },
		{ name: DATE_RANGE_TEXT.yesterday, from: "2026-12-06", to: "2026-12-06" },
		{ name: DATE_RANGE_TEXT.last7, from: "2026-12-01", to: TODAY },
	])("«$name» is $from to $to", ({ name, from, to }) => {
		const onChange = vi.fn();
		openCalendar(onChange);
		fireEvent.click(button(name));
		expect(onChange).toHaveBeenCalledExactlyOnceWith(from, to);
	});

	it.each(["Last 14 days", "Last 30 days", "This Month", "Last Month"])(
		"has no «%s»",
		(name) => {
			openCalendar();
			expect(inCalendar().queryByRole("button", { name })).toBeNull();
		},
	);
});

describe("DateRangePicker opened on dates that cannot be chosen", () => {
	it.each([
		{ name: "deleted", from: "2026-10-01", to: "2026-10-05" },
		{ name: "partly deleted", from: "2026-11-29", to: TODAY },
		{ name: "still to come", from: TODAY, to: "2026-12-08" },
	])("$name: the month of today, nothing chosen, «Apply» waits", (range) => {
		const onChange = vi.fn();
		openCalendar(onChange, range.from, range.to);
		expect(inCalendar().getByText("December 2026")).toBeVisible();
		expect(chosenDays()).toEqual([]);
		expect(button(DATE_RANGE_TEXT.apply)).toBeDisabled();

		fireEvent.click(day("2026-12-02"));
		fireEvent.click(day("2026-12-03"));
		expect(chosenDays()).toEqual(
			["2026-12-02", "2026-12-03"].map(formatFullDate),
		);
		fireEvent.click(button(DATE_RANGE_TEXT.apply));
		expect(onChange).toHaveBeenCalledExactlyOnceWith(
			"2026-12-02",
			"2026-12-03",
		);
	});

	it("follows the applied dates when Back changes them while it is open", () => {
		const picker = (ymd: string) => (
			<DateRangePicker
				from={ymd}
				to={ymd}
				onChange={() => {}}
				describedBy="range-note"
			/>
		);
		const { rerender } = render(picker(TODAY));
		fireEvent.click(dateButton());
		fireEvent.click(day("2026-12-03"));
		rerender(picker("2026-12-01"));
		expect(chosenDays()).toEqual([formatFullDate("2026-12-01")]);
		// A new range starts, the forgotten click is not its start
		fireEvent.click(day("2026-12-05"));
		expect(chosenDays()).toEqual([formatFullDate("2026-12-05")]);
		rerender(picker(FIRST_FULL_DAY));
		expect(inCalendar().getByText("November 2026")).toBeVisible();
		expect(chosenDays()).toEqual([formatFullDate(FIRST_FULL_DAY)]);
	});

	it("Cancel forgets a half-made choice", () => {
		openCalendar();
		fireEvent.click(day(TODAY));
		fireEvent.click(button(DATE_RANGE_TEXT.cancel));
		fireEvent.click(dateButton());
		expect(chosenDays()).toEqual([formatFullDate(TUESDAY_FIRST)]);
		// The next click starts a new range, it does not end the forgotten one
		fireEvent.click(day("2026-12-03"));
		expect(chosenDays()).toEqual([formatFullDate("2026-12-03")]);
	});
});

describe("DateRangePicker left open past UTC midnight", () => {
	it("does not apply a range whose first day went at midnight", () => {
		const onChange = vi.fn();
		openCalendar(onChange, FIRST_FULL_DAY, TODAY);
		setNow("2026-12-08", "00:00:01");
		fireEvent.click(button(DATE_RANGE_TEXT.apply));
		expect(onChange).not.toHaveBeenCalled();
		expect(chosenDays()).toEqual([]);
		expect(button(DATE_RANGE_TEXT.apply)).toBeDisabled();
	});

	it("the second click starts a new range when the first day went at midnight", () => {
		openCalendar();
		fireEvent.click(button(DATE_RANGE_TEXT.previousMonth));
		fireEvent.click(day(FIRST_FULL_DAY));
		fireEvent.click(button(DATE_RANGE_TEXT.nextMonth));
		setNow("2026-12-08", "00:00:01");
		fireEvent.click(day("2026-12-03"));
		expect(chosenDays()).toEqual([formatFullDate("2026-12-03")]);
	});

	it("offers the new day, and drops a choice whose first day is gone", () => {
		setNow(TODAY, "23:59:59");
		const onChange = vi.fn();
		openCalendar(onChange, FIRST_FULL_DAY, TODAY);
		expect(inCalendar().getByText("November 2026")).toBeVisible();
		setNow("2026-12-08", "00:00:01");
		fireEvent.click(button(DATE_RANGE_TEXT.nextMonth));

		expect(day("2026-12-08")).toBeEnabled();
		expect(chosenDays()).toEqual([]);
		expect(button(DATE_RANGE_TEXT.apply)).toBeDisabled();
		fireEvent.click(button(DATE_RANGE_TEXT.today));
		expect(onChange).toHaveBeenCalledExactlyOnceWith(
			"2026-12-08",
			"2026-12-08",
		);
	});
});
