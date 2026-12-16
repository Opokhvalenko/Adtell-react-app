import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EVENT_RETENTION_DAYS } from "@/config/analytics";
import { withTimeZone } from "@/test/withTimeZone";
import {
	Controls,
	type ControlsProps,
	EXPORT_TEXT,
	ExportActions,
	GROUP_TEXT,
	RETENTION_TEXT,
} from "./Controls";

function setup(
	range: Partial<Pick<ControlsProps, "from" | "to" | "groupBy">> = {},
) {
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

/** A December 2026 calendar day's name; ICU versions differ on the comma after the weekday. */
const dayName = (day: number) =>
	new RegExp(`^[A-Z][a-z]+,? ${day} December 2026$`);

const trigger = () => screen.getByRole("button", { name: /Dates \(UTC\)/ });

describe("date range picker", () => {
	it("names the trigger with the chosen range", () => {
		setup();
		expect(trigger()).toHaveAccessibleName("Dates (UTC) 1 Dec – 3 Dec 2026");
	});

	it("names one day once", () => {
		setup({ from: "2026-12-14", to: "2026-12-14" });
		expect(trigger()).toHaveAccessibleName("Dates (UTC) 14 Dec 2026");
	});

	it("shows a value that is not a real day as it is", () => {
		setup({ from: "2026-02-30", to: "2026-03-02" });
		expect(trigger()).toHaveAccessibleName(
			"Dates (UTC) 2026-02-30 – 2026-03-02",
		);
	});

	// The calendar used the browser language and the local zone before; now it names its own days
	describe.each([
		["en-US", "Europe/Kyiv"],
		["fr-FR", "America/Los_Angeles"],
	])("under %s in %s", (language, zone) => {
		afterEach(() => vi.unstubAllGlobals());

		it.each([1, 31])("names day %i of December in English", async (day) => {
			vi.stubGlobal("navigator", {
				...navigator,
				language,
				languages: [language],
			});
			await withTimeZone(zone, () => {
				setup({ from: "2026-12-01", to: "2026-12-03" });
				fireEvent.click(trigger());
				expect(screen.getByText("December 2026")).toBeVisible();
				expect(
					screen.getByRole("button", { name: dayName(day) }),
				).toBeVisible();
				expect(
					screen.getByRole("button", { name: /^Tuesday,? 1 December 2026$/ }),
				).toBeVisible();
			});
		});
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
	const FIRST_FULL_DAY = "7 Dec 2026";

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
			RETENTION_TEXT.partial("2 Dec 2026"),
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
		// «Nothing to export» is not «needs Day»: no reason line then
		expect(screen.queryByText(EXPORT_TEXT.chartNeedsDay)).toBeNull();
	});

	function renderActions(noDays: boolean) {
		const onOpenChart = vi.fn();
		render(
			<ExportActions
				noDays={noDays}
				onOpenChart={onOpenChart}
				onExportCSV={vi.fn()}
				onCopyCSV={vi.fn()}
			/>,
		);
		return {
			onOpenChart,
			chart: screen.getByRole("button", { name: "Chart" }),
		};
	}

	it("shows why Chart is blocked in a visible line, linked to the button", () => {
		const { onOpenChart, chart } = renderActions(true);
		const reason = screen.getByText(EXPORT_TEXT.chartNeedsDay);
		// jsdom has no CSS, so «visible» means: not the screen-reader-only class
		expect(reason).not.toHaveClass("sr-only");
		expect(reason).toBeVisible();
		expect(chart).toHaveAttribute("aria-describedby", reason.id);
		expect(chart).toHaveAccessibleDescription(EXPORT_TEXT.chartNeedsDay);
		// One source of the text: no tooltip copy of it
		expect(chart).not.toHaveAttribute("title");
		expect(chart).toHaveAttribute("aria-disabled", "true");
		fireEvent.click(chart);
		expect(onOpenChart).not.toHaveBeenCalled();
	});

	it("keeps the reason line empty when the rows have days", () => {
		const { onOpenChart, chart } = renderActions(false);
		expect(screen.queryByText(EXPORT_TEXT.chartNeedsDay)).toBeNull();
		expect(chart).not.toHaveAccessibleDescription();
		fireEvent.click(chart);
		expect(onOpenChart).toHaveBeenCalledOnce();
	});

	it("while exporting keeps CSV focusable, busy and the same width, and ignores presses", () => {
		const onExportCSV = vi.fn();
		render(
			<ExportActions
				exporting
				onOpenChart={vi.fn()}
				onExportCSV={onExportCSV}
				onCopyCSV={vi.fn()}
			/>,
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
		// Busy is not a blocked export: no reason line
		expect(csv).not.toHaveAttribute("aria-describedby");
	});

	it("while exporting keeps CSV enabled even when the rows go away, so focus stays on it", () => {
		const onExportCSV = vi.fn();
		render(
			<ExportActions
				disabled
				exporting
				onOpenChart={vi.fn()}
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
		expect(screen.getByRole("button", { name: "Chart" })).toBeDisabled();
		expect(
			screen.getByRole("button", { name: "Copy CSV to clipboard" }),
		).toBeDisabled();
	});

	it("with no metric shown blocks CSV and Copy with one visible reason", () => {
		const onExportCSV = vi.fn();
		const onCopyCSV = vi.fn();
		render(
			<ExportActions
				noMetrics
				noDays
				onOpenChart={vi.fn()}
				onExportCSV={onExportCSV}
				onCopyCSV={onCopyCSV}
			/>,
		);
		const reason = screen.getByText(EXPORT_TEXT.needsMetric);
		expect(reason).toBeVisible();
		for (const name of ["CSV", "Copy CSV to clipboard"]) {
			const button = screen.getByRole("button", { name });
			expect(button).toHaveAttribute("aria-disabled", "true");
			expect(button).toHaveAttribute("aria-describedby", reason.id);
			expect(button).toHaveAccessibleDescription(EXPORT_TEXT.needsMetric);
			fireEvent.click(button);
		}
		expect(onExportCSV).not.toHaveBeenCalled();
		expect(onCopyCSV).not.toHaveBeenCalled();
		// Both reasons in the one line, each linked only to its own buttons
		expect(
			screen.getByRole("button", { name: "Chart" }),
		).toHaveAccessibleDescription(EXPORT_TEXT.chartNeedsDay);
	});

	it("says nothing about metrics when there is nothing to export anyway", () => {
		render(
			<ExportActions
				disabled
				noMetrics
				onOpenChart={vi.fn()}
				onExportCSV={vi.fn()}
				onCopyCSV={vi.fn()}
			/>,
		);
		expect(screen.queryByText(EXPORT_TEXT.needsMetric)).toBeNull();
	});

	it("exports and copies on a press when nothing blocks them", () => {
		const onExportCSV = vi.fn();
		const onCopyCSV = vi.fn();
		render(
			<ExportActions
				onOpenChart={vi.fn()}
				onExportCSV={onExportCSV}
				onCopyCSV={onCopyCSV}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "CSV" }));
		fireEvent.click(
			screen.getByRole("button", { name: "Copy CSV to clipboard" }),
		);
		expect(onExportCSV).toHaveBeenCalledOnce();
		expect(onCopyCSV).toHaveBeenCalledOnce();
	});
});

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
		expect(group.querySelector("p")).toHaveClass("min-h-4");
	});
});
