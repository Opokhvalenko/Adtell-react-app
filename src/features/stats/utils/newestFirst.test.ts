import { describe, expect, it } from "vitest";
import type { StatRow } from "../types";
import { newestFirst } from "./newestFirst";

const row = (creativeId: string, date: Pick<StatRow, "day" | "hour">) => ({
	creativeId,
	...date,
});
const ids = (rows: readonly StatRow[]) => rows.map((r) => r.creativeId);

describe("newestFirst", () => {
	it("puts the newest day first and keeps the order inside a day", () => {
		const rows = [
			row("a", { day: "2026-12-30" }),
			row("b", { day: "2026-12-31" }),
			row("c", { day: "2026-12-31" }),
			row("d", { day: "2027-01-01" }),
		];
		expect(ids(newestFirst(rows))).toEqual(["d", "b", "c", "a"]);
	});

	it.each([
		["with the day", { day: "2026-12-28" }],
		["alone", {}],
	])("puts the newest hour first, %s", (_, day) => {
		const rows = [
			row("a", { ...day, hour: "2026-12-28T09:00Z" }),
			row("b", { ...day, hour: "2026-12-28T10:00Z" }),
			row("c", { ...day, hour: "2026-12-28T23:00Z" }),
		];
		expect(ids(newestFirst(rows))).toEqual(["c", "b", "a"]);
	});

	it("puts rows without a date last", () => {
		const rows = [
			row("a", { day: "" }),
			row("b", { day: null }),
			row("c", { day: "2026-12-28" }),
		];
		expect(ids(newestFirst(rows))).toEqual(["c", "a", "b"]);
	});

	it("keeps the order of rows not grouped by a date", () => {
		const rows = [row("z", {}), row("a", {}), row("m", {})];
		expect(ids(newestFirst(rows))).toEqual(["z", "a", "m"]);
	});

	it("does not change the given rows: they belong to the query cache", () => {
		const rows = Object.freeze([
			row("a", { day: "2026-12-28" }),
			row("b", { day: "2026-12-29" }),
		]);
		expect(ids(newestFirst(rows))).toEqual(["b", "a"]);
		expect(ids(rows)).toEqual(["a", "b"]);
	});
});
