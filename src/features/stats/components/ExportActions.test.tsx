import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExportActions } from "./ExportActions";

describe("ExportActions", () => {
	it("is disabled when there is nothing to export", () => {
		const onExportCSV = vi.fn();
		render(
			<ExportActions disabled onExportCSV={onExportCSV} onCopyCSV={vi.fn()} />,
		);
		for (const button of screen.getAllByRole("button")) {
			expect(button).toBeDisabled();
		}
	});

	it("while exporting keeps CSV focusable, busy and the same width, and ignores presses", () => {
		const onExportCSV = vi.fn();
		render(
			<ExportActions exporting onExportCSV={onExportCSV} onCopyCSV={vi.fn()} />,
		);
		const csv = screen.getByRole("button", { name: "CSV" });
		expect(csv).toBeEnabled();
		expect(csv).toHaveAttribute("aria-disabled", "true");
		expect(csv).toHaveAttribute("aria-busy", "true");
		expect(csv).toHaveTextContent("CSV");
		// The spinner takes the download icon's place (same size), not a second icon
		expect(csv.querySelectorAll("svg")).toHaveLength(1);
		expect(csv.querySelector("svg")).toHaveClass("size-4", "animate-spin");
		fireEvent.click(csv);
		expect(onExportCSV).not.toHaveBeenCalled();
	});

	it("while exporting keeps CSV enabled even when the rows go away, so focus stays on it", () => {
		const onExportCSV = vi.fn();
		render(
			<ExportActions
				disabled
				exporting
				onExportCSV={onExportCSV}
				onCopyCSV={vi.fn()}
			/>,
		);
		const csv = screen.getByRole("button", { name: "CSV" });
		expect(csv).toBeEnabled();
		expect(csv).toHaveAttribute("aria-disabled", "true");
		fireEvent.click(csv);
		expect(onExportCSV).not.toHaveBeenCalled();
		// The others have nothing running: plainly disabled
		expect(
			screen.getByRole("button", { name: "Copy CSV to clipboard" }),
		).toBeDisabled();
	});

	it("exports and copies on a press when nothing blocks them", () => {
		const onExportCSV = vi.fn();
		const onCopyCSV = vi.fn();
		render(<ExportActions onExportCSV={onExportCSV} onCopyCSV={onCopyCSV} />);
		fireEvent.click(screen.getByRole("button", { name: "CSV" }));
		fireEvent.click(
			screen.getByRole("button", { name: "Copy CSV to clipboard" }),
		);
		expect(onExportCSV).toHaveBeenCalledOnce();
		expect(onCopyCSV).toHaveBeenCalledOnce();
	});
});
