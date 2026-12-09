import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Controls, type ControlsProps, ExportActions } from "./Controls";

function setup() {
	const props: ControlsProps = {
		from: "2026-12-01",
		to: "2026-12-03",
		groupBy: "day",
		setFrom: vi.fn(),
		setTo: vi.fn(),
		setGroupBy: vi.fn(),
		viewName: "",
		setViewName: vi.fn(),
		names: [],
		onSaveView: vi.fn(),
		onLoadView: vi.fn(),
	};
	render(<Controls {...props} />);
	return props;
}

const dayName = (day: number) =>
	new Date(2026, 11, day).toLocaleDateString(undefined, { dateStyle: "full" });

const trigger = () => screen.getByRole("button", { name: /Dates \(UTC\)/ });

describe("date range picker", () => {
	it("names the trigger with the chosen range", () => {
		setup();
		expect(trigger()).toHaveAccessibleName(
			"Dates (UTC) 12/01/2026 - 12/03/2026",
		);
	});

	it("picks a range with two clicks, in any order", () => {
		const props = setup();
		fireEvent.click(trigger());
		fireEvent.click(screen.getByRole("button", { name: dayName(10) }));
		fireEvent.click(screen.getByRole("button", { name: dayName(5) }));
		fireEvent.click(screen.getByRole("button", { name: "Apply" }));
		expect(props.setFrom).toHaveBeenCalledWith("2026-12-05");
		expect(props.setTo).toHaveBeenCalledWith("2026-12-10");
	});

	it("closes on Escape without applying and returns focus", () => {
		const props = setup();
		fireEvent.click(trigger());
		fireEvent.click(screen.getByRole("button", { name: dayName(5) }));
		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(trigger()).toHaveFocus();
		expect(props.setFrom).not.toHaveBeenCalled();
	});

	it("closes on a click outside without applying", () => {
		const props = setup();
		fireEvent.click(trigger());
		fireEvent.click(screen.getByRole("button", { name: dayName(5) }));
		fireEvent.mouseDown(document.body);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(trigger()).toHaveAttribute("aria-expanded", "false");
		expect(props.setFrom).not.toHaveBeenCalled();
	});

	it("forgets a half-picked range when closed with its own button", () => {
		setup();
		fireEvent.click(trigger());
		fireEvent.click(screen.getByRole("button", { name: dayName(20) }));
		fireEvent.click(trigger());
		fireEvent.click(trigger());
		expect(screen.getByRole("button", { name: dayName(20) })).toHaveAttribute(
			"aria-pressed",
			"false",
		);
		expect(screen.getByRole("button", { name: dayName(2) })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	});
});

describe("ExportActions", () => {
	it("is disabled when there is nothing to export", () => {
		const onExportCSV = vi.fn();
		render(
			<ExportActions
				disabled
				onOpenChart={vi.fn()}
				onExportCSV={onExportCSV}
				onCopyCSV={vi.fn()}
			/>,
		);
		for (const button of screen.getAllByRole("button")) {
			expect(button).toBeDisabled();
		}
	});
});
