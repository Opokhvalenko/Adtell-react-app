import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EVENT_RETENTION_DAYS } from "@/config/analytics";
import { withTimeZone } from "@/test/withTimeZone";
import {
	Controls,
	type ControlsProps,
	ExportActions,
	RETENTION_TEXT,
} from "./Controls";

function setup(range: Partial<Pick<ControlsProps, "from" | "to">> = {}) {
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
		...range,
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

describe("retention hint", () => {
	/** 10:00 UTC: the backend has already deleted the first 10 hours of 2026-12-06. */
	const NOW = new Date("2026-12-14T10:00:00Z");
	const FIRST_FULL_DAY = "12/07/2026";

	function setupAt(now: Date, range: Pick<ControlsProps, "from" | "to">) {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(now);
		setup(range);
	}

	afterEach(() => {
		vi.useRealTimers();
	});

	const hint = () => screen.getByRole("status");

	// A tripwire: the backend owns this number, so changing it here must be a deliberate edit
	it("matches the backend default of 8 days", () => {
		expect(EVENT_RETENTION_DAYS).toBe(8);
	});

	it("says how long events are kept and describes the date button", () => {
		setupAt(NOW, { from: "2026-12-08", to: "2026-12-14" });
		expect(hint()).toHaveTextContent(RETENTION_TEXT.kept);
		expect(trigger()).toHaveAccessibleDescription(RETENTION_TEXT.kept);
	});

	it("does not warn when the range starts on the first full day", () => {
		setupAt(NOW, { from: "2026-12-07", to: "2026-12-14" });
		expect(hint()).toHaveTextContent(RETENTION_TEXT.kept);
	});

	it("warns when the range starts on the partly deleted day", () => {
		setupAt(NOW, { from: "2026-12-06", to: "2026-12-14" });
		expect(hint()).toHaveTextContent(RETENTION_TEXT.partial(FIRST_FULL_DAY));
		expect(trigger()).toHaveAccessibleDescription(
			RETENTION_TEXT.partial(FIRST_FULL_DAY),
		);
	});

	it("warns for a range that ends before the first full day", () => {
		setupAt(NOW, { from: "2026-11-01", to: "2026-11-30" });
		expect(hint()).toHaveTextContent(RETENTION_TEXT.partial(FIRST_FULL_DAY));
	});

	it.each([
		["complete on day 8", "2026-12-08T12:00:00Z", RETENTION_TEXT.kept],
		[
			"partial on day 9",
			"2026-12-09T12:00:00Z",
			RETENTION_TEXT.partial("12/02/2026"),
		],
	])("treats This Month as %s", (_case, now, text) => {
		setupAt(new Date(now), { from: "2026-12-01", to: "2026-12-31" });
		expect(hint()).toHaveTextContent(text);
	});

	it("uses the UTC day, not the local one, near midnight", async () => {
		// 23:30 UTC on 14 Dec is already 15 Dec in Kyiv; the cutoff stays 7 Dec
		await withTimeZone("Europe/Kyiv", () => {
			setupAt(new Date("2026-12-14T23:30:00Z"), {
				from: "2026-12-07",
				to: "2026-12-14",
			});
			expect(hint()).toHaveTextContent(RETENTION_TEXT.kept);
		});
	});

	it("uses the UTC day where the local day is still yesterday", async () => {
		// 00:30 UTC on 14 Dec is 13 Dec in Los Angeles; the cutoff stays 7 Dec, so 6 Dec warns
		await withTimeZone("America/Los_Angeles", () => {
			setupAt(new Date("2026-12-14T00:30:00Z"), {
				from: "2026-12-06",
				to: "2026-12-14",
			});
			expect(hint()).toHaveTextContent(RETENTION_TEXT.partial(FIRST_FULL_DAY));
		});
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
