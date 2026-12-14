import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { MODAL_TEXT } from "@/components/ui/Modal";
import { METRICS } from "../constants/metrics";
import type { StatRow } from "../types";
import {
	CHART_DIALOG_TITLE,
	ChartModal,
	dayTick,
	dayTitle,
} from "./ChartModal";

const ROWS: StatRow[] = [
	{ day: "2026-12-08", count: 120, wins: 4, cpmAvg: 1.25 },
	{ day: "2026-12-09", count: 95, wins: 0, cpmAvg: null },
];
const OPEN_LABEL = "Chart";
const CLOSE_NAME = MODAL_TEXT.close;

/** The Stats page in miniature: a button that opens the dialog and owns `open`. */
function Harness() {
	const [open, setOpen] = useState(false);
	return (
		<div data-testid="app">
			<button type="button" onClick={() => setOpen(true)}>
				{OPEN_LABEL}
			</button>
			<ChartModal
				open={open}
				onClose={() => setOpen(false)}
				data={ROWS}
				metrics={["count", "wins"]}
				metricMeta={METRICS}
			/>
		</div>
	);
}

async function openDialog(): Promise<{
	trigger: HTMLElement;
	dialog: HTMLElement;
}> {
	render(<Harness />);
	const trigger = screen.getByRole("button", { name: OPEN_LABEL });
	trigger.focus();
	fireEvent.click(trigger);
	const dialog = await screen.findByRole("dialog", {
		name: CHART_DIALOG_TITLE,
	});
	return { trigger, dialog };
}

async function expectClosedWithFocusOn(trigger: HTMLElement): Promise<void> {
	await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	await waitFor(() => expect(trigger).toHaveFocus());
}

describe("ChartModal", () => {
	it("renders nothing while closed", () => {
		render(<Harness />);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("opens as a named modal dialog with focus on Close", async () => {
		const { dialog } = await openDialog();

		expect(dialog).toHaveAttribute("aria-modal", "true");
		await waitFor(() =>
			expect(screen.getByRole("button", { name: CLOSE_NAME })).toHaveFocus(),
		);
		// Only one way to close inside the panel; the old in-panel duplicate is gone
		expect(screen.getAllByRole("button", { name: /close/i })).toHaveLength(1);
		expect(dialog.querySelector(".max-w-5xl")).not.toBeNull();
	});

	// jsdom does not apply the `inert` / `aria-hidden` on the page behind, nor move focus on Tab:
	// the focus trap is checked in the browser. Here: the dialog lives in a portal, outside the page.
	it("renders in a portal outside the page", async () => {
		const { dialog } = await openDialog();

		expect(screen.getByTestId("app").contains(dialog)).toBe(false);
		expect(dialog.closest("[data-headlessui-portal]")).not.toBeNull();
	});

	it("closes on Escape pressed inside the panel and returns focus", async () => {
		const { trigger } = await openDialog();
		const close = screen.getByRole("button", { name: CLOSE_NAME });

		fireEvent.keyDown(close, { key: "Escape" });

		await expectClosedWithFocusOn(trigger);
	});

	it("closes on Close and returns focus", async () => {
		const { trigger } = await openDialog();

		fireEvent.click(screen.getByRole("button", { name: CLOSE_NAME }));

		await expectClosedWithFocusOn(trigger);
	});

	it("closes on a click outside the panel and returns focus", async () => {
		const { trigger } = await openDialog();
		const backdrop = document.querySelector<HTMLElement>(
			'[data-headlessui-portal] [aria-hidden="true"]',
		);
		if (!backdrop) throw new Error("backdrop not rendered");

		fireEvent.pointerDown(backdrop);
		fireEvent.mouseDown(backdrop);
		fireEvent.pointerUp(backdrop);
		fireEvent.mouseUp(backdrop);
		fireEvent.click(backdrop);

		await expectClosedWithFocusOn(trigger);
	});
});

// Recharts draws no axis in jsdom (zero-size container), so the formatters are checked directly
describe("chart day labels", () => {
	it("shows 13 Dec on the axis and 13 Dec 2026 in the tooltip", () => {
		expect(dayTick("2026-12-13")).toBe("13 Dec");
		expect(dayTitle("2026-12-13")).toBe("13 Dec 2026");
	});

	it("keeps a value that is not a day as it is", () => {
		// Rows not grouped by day have no day: the axis key is ""
		expect(dayTick("")).toBe("");
		expect(dayTitle("")).toBe("");
		expect(dayTick("2026-02-30")).toBe("2026-02-30");
		expect(dayTick(7)).toBe("");
	});
});
