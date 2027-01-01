import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EVENT_RETENTION_DAYS } from "@/config/analytics";
import { withTimeZone } from "@/test/withTimeZone";
import { DatesChoice, RETENTION_TEXT } from "./DatesChoice";

type Range = { from: string; to: string };

function setup(range: Partial<Range> = {}) {
	const props = {
		from: "2026-12-01",
		to: "2026-12-03",
		onChange: vi.fn(),
		...range,
	};
	render(<DatesChoice {...props} />);
	return props;
}

/** A December 2026 calendar day's name; ICU versions differ on the comma after the weekday. */
const dayName = (day: number) =>
	new RegExp(`^[A-Z][a-z]+,? ${day} December 2026$`);

const trigger = () => screen.getByRole("button", { name: /Dates \(UTC\)/ });

describe("date range picker", () => {
	// 1 to 8 December can be chosen
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
	});
	afterEach(() => vi.useRealTimers());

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
		fireEvent.click(screen.getByRole("button", { name: dayName(8) }));
		fireEvent.click(screen.getByRole("button", { name: dayName(5) }));
		fireEvent.click(screen.getByRole("button", { name: "Apply" }));
		expect(props.onChange).toHaveBeenCalledExactlyOnceWith(
			"2026-12-05",
			"2026-12-08",
		);
	});

	it("closes on Escape without applying and returns focus", () => {
		const props = setup();
		fireEvent.click(trigger());
		fireEvent.click(screen.getByRole("button", { name: dayName(5) }));
		fireEvent.keyDown(document, { key: "Escape" });
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(trigger()).toHaveFocus();
		expect(props.onChange).not.toHaveBeenCalled();
	});

	it("closes on a click outside without applying", () => {
		const props = setup();
		fireEvent.click(trigger());
		fireEvent.click(screen.getByRole("button", { name: dayName(5) }));
		fireEvent.mouseDown(document.body);
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(trigger()).toHaveAttribute("aria-expanded", "false");
		expect(props.onChange).not.toHaveBeenCalled();
	});

	it("forgets a half-picked range when closed with its own button", () => {
		setup();
		fireEvent.click(trigger());
		fireEvent.click(screen.getByRole("button", { name: dayName(7) }));
		fireEvent.click(trigger());
		fireEvent.click(trigger());
		expect(screen.getByRole("button", { name: dayName(7) })).toHaveAttribute(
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

	function setupAt(now: Date, range: Partial<Range>) {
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
	])("says a month up to its end is %s", (_case, now, text) => {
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
