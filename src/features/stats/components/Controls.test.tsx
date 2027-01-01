import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
	COLUMNS_TEXT,
	Controls,
	type ControlsProps,
	GROUP_TEXT,
} from "./Controls";

function setup(
	choices: Partial<Pick<ControlsProps, "groupBy" | "metrics">> = {},
) {
	const props: ControlsProps = {
		groupBy: "day",
		setGroupBy: vi.fn(),
		metrics: ["count", "bids", "wins", "cpmAvg"],
		setMetrics: vi.fn(),
		savedViews: null,
		filters: null,
		...choices,
	};
	render(<Controls {...props} />);
	return props;
}

describe("Group by", () => {
	const chip = (name: string) => screen.getByRole("button", { name });

	it("shows the grouping as pressed buttons in a named group", () => {
		setup({ groupBy: "day,adapter" });
		expect(
			screen.getByRole("group", { name: GROUP_TEXT.legend }),
		).toBeVisible();
		expect(chip("Day")).toHaveAttribute("aria-pressed", "true");
		expect(chip("Event")).toHaveAttribute("aria-pressed", "false");
		expect(chip("Adapter")).toHaveAttribute("aria-pressed", "true");
		// Not by colour alone: a pressed button has a check mark
		expect(chip("Day").querySelector("svg")).not.toBeNull();
		expect(chip("Event").querySelector("svg")).toBeNull();
	});

	it.each([
		["day,adapter", "Event", "day,event,adapter"],
		["adapter", "Day", "day,adapter"],
		["day,event", "Day", "event"],
		// A saved view in any order still gives the backend order
		["event, day,foo", "Adapter", "day,event,adapter"],
	])("from %j, a click on %s sets %j", (groupBy, name, expected) => {
		const props = setup({ groupBy });
		fireEvent.click(chip(name));
		expect(props.setGroupBy).toHaveBeenCalledWith(expected);
	});

	it("keeps the last pressed button and says why", () => {
		const props = setup({ groupBy: "event" });
		const last = chip("Event");
		expect(last).toHaveAttribute("aria-disabled", "true");
		expect(last).toHaveAccessibleDescription(GROUP_TEXT.keepOne);
		// Still focusable, so a keyboard user hears the reason
		expect(last).not.toBeDisabled();
		fireEvent.click(last);
		expect(props.setGroupBy).not.toHaveBeenCalled();
		expect(chip("Day")).not.toHaveAttribute("aria-disabled");
	});

	it("has no hint with two or more pressed, and the hint line keeps its place", () => {
		setup({ groupBy: "day,event" });
		expect(chip("Day")).not.toHaveAttribute("aria-describedby");
		expect(screen.queryByText(GROUP_TEXT.keepOne)).not.toBeInTheDocument();
		const group = screen.getByRole("group", { name: GROUP_TEXT.legend });
		expect(group.querySelector(".min-h-5")).not.toBeNull();
	});
});

describe("Columns", () => {
	const row = () => screen.getByRole("group", { name: COLUMNS_TEXT.legend });
	const column = (name: string) => within(row()).getByRole("button", { name });

	it("has a button for every column that can go, marked not by colour alone", () => {
		setup({ metrics: ["count", "wins"] });
		expect(
			within(row())
				.getAllByRole("button")
				.map((b) => [b.textContent, b.getAttribute("aria-pressed")]),
		).toEqual([
			["Events", "true"],
			["Bids", "false"],
			["Wins", "true"],
			["eCPM, USD", "false"],
		]);
		expect(column("Wins").querySelector("svg")).not.toBeNull();
		expect(column("Bids").querySelector("svg")).toBeNull();
		expect(within(row()).getByText(COLUMNS_TEXT.always)).toBeVisible();
	});

	it("adds a column in its own place and takes away even the last one", () => {
		const props = setup({ metrics: ["wins"] });
		fireEvent.click(column("Bids"));
		expect(props.setMetrics).toHaveBeenLastCalledWith(["bids", "wins"]);
		fireEvent.click(column("Wins"));
		expect(props.setMetrics).toHaveBeenLastCalledWith([]);
	});
});
