import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { StatsFilters } from "../types";
import { CPM_FIELD_LABELS, CPM_FILTER_TEXT } from "../utils/cpmFilter";
import { FILTER_TEXT } from "./filterText";
import { ValueFilters } from "./ValueFilters";

const RESET = { onReset: () => {}, resetCount: 0 };

function setup(filters: StatsFilters = {}) {
	const onChange = vi.fn();
	render(<ValueFilters filters={filters} onChange={onChange} {...RESET} />);
	return onChange;
}

const list = (name: string) => screen.getByRole("combobox", { name });
const field = (name: string) => screen.getByRole("textbox", { name });

function type(name: string, value: string): HTMLElement {
	const input = field(name);
	fireEvent.change(input, { target: { value } });
	return input;
}

describe("ValueFilters", () => {
	it("lists the known events and adapters by name, with All first", () => {
		const onChange = setup();
		const names = (label: string) =>
			within(list(label))
				.getAllByRole("option")
				.map((o) => o.textContent);
		expect(names(FILTER_TEXT.event)).toEqual(
			expect.arrayContaining(["Bid won", "Ad module loaded"]),
		);
		expect(names(FILTER_TEXT.event)[0]).toBe(FILTER_TEXT.all);
		expect(names(FILTER_TEXT.adapter)).toEqual([
			FILTER_TEXT.all,
			"Prebid",
			"AdTell ad",
		]);
		fireEvent.change(list(FILTER_TEXT.event), { target: { value: "bidWon" } });
		expect(onChange).toHaveBeenLastCalledWith({ event: "bidWon" });
		fireEvent.change(list(FILTER_TEXT.adapter), {
			target: { value: "adtell" },
		});
		expect(onChange).toHaveBeenLastCalledWith({ adapter: "adtell" });
	});

	it("All takes the filter away", () => {
		const onChange = setup({ event: "bidWon" });
		expect(list(FILTER_TEXT.event)).toHaveValue("bidWon");
		fireEvent.change(list(FILTER_TEXT.event), { target: { value: "" } });
		expect(onChange).toHaveBeenLastCalledWith({ event: undefined });
	});

	it("applies the creative ID on Enter or on leaving the field, not per letter", () => {
		const onChange = setup();
		const input = type(FILTER_TEXT.creativeId, "банер-🎉");
		expect(onChange).not.toHaveBeenCalled();
		fireEvent.keyDown(input, { key: "Enter" });
		expect(onChange).toHaveBeenLastCalledWith({ creativeId: "банер-🎉" });
		type(FILTER_TEXT.creativeId, " a b ");
		fireEvent.blur(input);
		expect(onChange).toHaveBeenLastCalledWith({ creativeId: "a b" });
		type(FILTER_TEXT.creativeId, "   ");
		fireEvent.blur(input);
		expect(onChange).toHaveBeenLastCalledWith({ creativeId: undefined });
	});

	it("keeps a creative ID of 128 whole characters, emoji too, and cuts the rest", () => {
		const onChange = setup();
		fireEvent.blur(type(FILTER_TEXT.creativeId, "🎉".repeat(129)));
		expect(onChange).toHaveBeenLastCalledWith({ creativeId: "🎉".repeat(128) });
	});

	it("applies both CPM fields together, and an emptied one goes away", () => {
		const onChange = setup();
		type(CPM_FIELD_LABELS.from, "2.6");
		const to = type(CPM_FIELD_LABELS.to, "2,6");
		expect(onChange).not.toHaveBeenCalled();
		fireEvent.keyDown(to, { key: "Enter" });
		expect(onChange).toHaveBeenLastCalledWith({ cpmMin: 2.6, cpmMax: 2.6 });
		fireEvent.blur(type(CPM_FIELD_LABELS.from, ""));
		expect(onChange).toHaveBeenLastCalledWith({
			cpmMin: undefined,
			cpmMax: 2.6,
		});
		expect(to).toHaveAttribute("inputmode", "decimal");
	});

	it("the price fields name their currency", () => {
		setup();
		expect(field("CPM from, USD")).toBeVisible();
		expect(field("CPM to, USD")).toBeVisible();
	});

	it("a wrong CPM applies nothing and says why at the wrong field", () => {
		const onChange = setup();
		expect(field(CPM_FIELD_LABELS.from)).toHaveAccessibleDescription(
			CPM_FILTER_TEXT.hint,
		);
		const from = type(CPM_FIELD_LABELS.from, "-1");
		fireEvent.blur(from);
		expect(onChange).not.toHaveBeenCalled();
		expect(screen.getByText(CPM_FILTER_TEXT.notAPrice(["from"]))).toBeVisible();
		expect(from).toBeInvalid();
		expect(from).toHaveAccessibleDescription(
			CPM_FILTER_TEXT.notAPrice(["from"]),
		);
		expect(field(CPM_FIELD_LABELS.to)).toBeValid();
		expect(field(CPM_FIELD_LABELS.to)).not.toHaveAccessibleDescription();

		// Typing takes the mark away
		type(CPM_FIELD_LABELS.from, "1");
		expect(from).toBeValid();
		expect(screen.getByText(FILTER_TEXT.pressEnter)).toBeVisible();
		fireEvent.blur(from);
		expect(onChange).toHaveBeenLastCalledWith({
			cpmMin: 1,
			cpmMax: undefined,
		});
	});

	it.each([
		["2.0 for 2", CPM_FIELD_LABELS.from, "2.0", false],
		["an emptied price", CPM_FIELD_LABELS.from, "", true],
		["another price", CPM_FIELD_LABELS.to, "3", true],
		["a wrong price not sent yet", CPM_FIELD_LABELS.to, "abc", true],
		["spaces around the same ID", FILTER_TEXT.creativeId, " x1 ", false],
		["another ID", FILTER_TEXT.creativeId, "x12", true],
		["an emptied ID", FILTER_TEXT.creativeId, "", true],
	])("«Press Enter»: %s", (_case, name, text, waits) => {
		setup({ cpmMin: 2, creativeId: "x1" });
		expect(screen.queryByText(FILTER_TEXT.pressEnter)).toBeNull();
		const input = type(name, text);
		expect(screen.queryAllByText(FILTER_TEXT.pressEnter)).toHaveLength(
			waits ? 1 : 0,
		);
		if (waits)
			expect(input).toHaveAccessibleDescription(FILTER_TEXT.pressEnter);
	});

	it("«Press Enter» describes only the kind of field that waits", () => {
		setup();
		const id = type(FILTER_TEXT.creativeId, "x");
		const from = field(CPM_FIELD_LABELS.from);
		expect(from).not.toHaveAccessibleDescription();
		type(FILTER_TEXT.creativeId, "");
		fireEvent.blur(type(CPM_FIELD_LABELS.from, "abc"));
		type(FILTER_TEXT.creativeId, "x");
		// One line: the error stays the one that is said
		expect(screen.queryByText(FILTER_TEXT.pressEnter)).toBeNull();
		expect(id).not.toHaveAccessibleDescription();
	});

	it.each([
		["nothing", {}, "", false],
		["a filter taken away", { event: undefined }, "", false],
		["a price of 0", { cpmMin: 0 }, "", true],
		["an event", { event: "bidWon" }, "", true],
		["typed text only", {}, "x", true],
	])("«Reset filters» with %s", (_case, filters, text, shown) => {
		setup(filters);
		if (text) type(FILTER_TEXT.creativeId, text);
		expect(
			screen.queryAllByRole("button", { name: FILTER_TEXT.reset }),
		).toHaveLength(shown ? 1 : 0);
	});
});
