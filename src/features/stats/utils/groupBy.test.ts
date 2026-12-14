import { describe, expect, it } from "vitest";
import { groupByParam, parseGroupBy, toggleGroupKey } from "./groupBy";

describe("parseGroupBy", () => {
	it("keeps the backend order whatever the text order", () => {
		expect(parseGroupBy("adapter,day")).toEqual(["day", "adapter"]);
		expect(parseGroupBy("event,adapter,day")).toEqual([
			"day",
			"event",
			"adapter",
		]);
	});

	it("drops spaces, repeats and unknown keys", () => {
		expect(parseGroupBy(" event , day,event,foo")).toEqual(["day", "event"]);
	});

	it("is case-sensitive, like the backend", () => {
		expect(parseGroupBy("Day,event")).toEqual(["event"]);
	});

	it.each(["", " , ", "foo", "DAY", "__proto__"])(
		"falls back to day for %j",
		(text) => {
			expect(parseGroupBy(text)).toEqual(["day"]);
		},
	);
});

describe("toggleGroupKey", () => {
	it("adds a key in the backend order", () => {
		expect(toggleGroupKey(["adapter"], "day")).toEqual(["day", "adapter"]);
		expect(toggleGroupKey(["day", "adapter"], "event")).toEqual([
			"day",
			"event",
			"adapter",
		]);
	});

	it("removes a key", () => {
		expect(toggleGroupKey(["day", "event"], "day")).toEqual(["event"]);
	});

	it("keeps the last key", () => {
		expect(toggleGroupKey(["event"], "event")).toEqual(["event"]);
	});
});

describe("groupByParam", () => {
	it("joins keys with commas", () => {
		expect(groupByParam(["day", "event"])).toBe("day,event");
		expect(groupByParam(parseGroupBy("event, day,foo"))).toBe("day,event");
	});
});
