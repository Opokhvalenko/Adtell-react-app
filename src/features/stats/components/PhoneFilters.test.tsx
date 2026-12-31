import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import type { StatsFilters } from "../types";
import { CPM_FIELD_LABELS, CPM_FILTER_TEXT } from "../utils/cpmFilter";
import { FILTER_TEXT } from "./filterText";
import { PhoneFilters } from "./PhoneFilters";
import { ValueFilters } from "./ValueFilters";

/** The two together, as on the page. */
function Page() {
	const [filters, setFilters] = useState<StatsFilters>({});
	return (
		<PhoneFilters filters={filters}>
			<ValueFilters
				filters={filters}
				onChange={(changed) => setFilters((old) => ({ ...old, ...changed }))}
				onReset={() => {}}
				resetCount={0}
			/>
		</PhoneFilters>
	);
}

const button = () => screen.getByRole("button", { name: /^Filters/ });
const field = (name: string) => screen.getByRole("textbox", { name });

function choose(name: string, value: string): void {
	fireEvent.change(screen.getByRole("combobox", { name }), {
		target: { value },
	});
}

function apply(name: string, value: string): void {
	fireEvent.change(field(name), { target: { value } });
	fireEvent.blur(field(name));
}

describe("PhoneFilters", () => {
	it("is closed at first, and a press opens and closes the fields it names", () => {
		render(<Page />);
		expect(button()).toHaveAttribute("aria-expanded", "false");
		const fields = document.getElementById(
			button().getAttribute("aria-controls") ?? "",
		);
		expect(fields).toContainElement(field(FILTER_TEXT.creativeId));
		fireEvent.click(button());
		expect(button()).toHaveAttribute("aria-expanded", "true");
		fireEvent.click(button());
		expect(button()).toHaveAttribute("aria-expanded", "false");
	});

	it("says how many filters are applied, open or closed", () => {
		render(<Page />);
		expect(button()).toHaveAccessibleName("Filters");
		fireEvent.click(button());
		choose(FILTER_TEXT.adapter, "adtell");
		expect(button()).toHaveAccessibleName("Filters (1)");
		apply(FILTER_TEXT.creativeId, "42");
		expect(button()).toHaveAccessibleName("Filters (2)");
		fireEvent.click(button());
		expect(button()).toHaveAccessibleName("Filters (2)");
		choose(FILTER_TEXT.adapter, "");
		apply(FILTER_TEXT.creativeId, " ");
		expect(button()).toHaveAccessibleName("Filters");
	});

	it("counts the two prices apart, and a price of 0 too", () => {
		render(<Page />);
		apply(CPM_FIELD_LABELS.from, "0");
		expect(button()).toHaveAccessibleName("Filters (1)");
		apply(CPM_FIELD_LABELS.to, "2.5");
		expect(button()).toHaveAccessibleName("Filters (2)");
	});

	it("does not count a wrong price, and keeps its text and message while closed", () => {
		render(<Page />);
		fireEvent.click(button());
		apply(CPM_FIELD_LABELS.from, "abc");
		expect(button()).toHaveAccessibleName("Filters");
		fireEvent.click(button());
		fireEvent.click(button());
		expect(field(CPM_FIELD_LABELS.from)).toHaveValue("abc");
		expect(field(CPM_FIELD_LABELS.from)).toBeInvalid();
		expect(screen.queryByText(CPM_FILTER_TEXT.hint)).not.toBeInTheDocument();
	});
});
