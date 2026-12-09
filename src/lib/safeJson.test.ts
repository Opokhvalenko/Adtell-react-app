import { describe, expect, it } from "vitest";
import { CIRCULAR, safeStringify, UNSERIALIZABLE } from "./safeJson";

describe("safeStringify", () => {
	it("indents plain JSON", () => {
		expect(safeStringify({ a: 1 })).toBe('{\n  "a": 1\n}');
	});

	it("marks a circular reference and keeps the rest valid JSON", () => {
		const looped: Record<string, unknown> = { id: "x" };
		looped.self = looped;
		expect(JSON.parse(safeStringify(looped))).toEqual({
			id: "x",
			self: CIRCULAR,
		});
	});

	it("one circular item does not spoil the others in a list", () => {
		const looped: Record<string, unknown> = { id: "bad" };
		looped.self = looped;
		expect(JSON.parse(safeStringify([{ id: "ok" }, looped]))).toEqual([
			{ id: "ok" },
			{ id: "bad", self: CIRCULAR },
		]);
	});

	it("writes an object shared by two siblings twice, not as circular", () => {
		const shared = { cpm: 1 };
		expect(JSON.parse(safeStringify({ a: shared, b: shared }))).toEqual({
			a: { cpm: 1 },
			b: { cpm: 1 },
		});
	});

	it("writes a deep object shared by two branches in full in both", () => {
		const shared = { cpm: 1 };
		const value = { a: { x: { deep: shared } }, b: { y: shared } };
		expect(JSON.parse(safeStringify(value))).toEqual({
			a: { x: { deep: { cpm: 1 } } },
			b: { y: { cpm: 1 } },
		});
	});

	it("unwinds several levels before a sibling that was met deep inside", () => {
		const shared = { k: { v: 1 } };
		expect(JSON.parse(safeStringify({ a: { x: shared }, b: shared }))).toEqual({
			a: { x: { k: { v: 1 } } },
			b: { k: { v: 1 } },
		});
	});

	it("marks an indirect cycle and a cycle inside an array", () => {
		const a: Record<string, unknown> = { id: "a" };
		const b: Record<string, unknown> = { id: "b", back: a };
		a.next = b;
		const list: unknown[] = [1];
		list.push(list);
		expect(JSON.parse(safeStringify({ a, list }))).toEqual({
			a: { id: "a", next: { id: "b", back: CIRCULAR } },
			list: [1, CIRCULAR],
		});
	});

	it("keeps toJSON values such as dates", () => {
		const at = new Date("2026-12-09T10:00:00Z");
		expect(JSON.parse(safeStringify({ at }))).toEqual({
			at: "2026-12-09T10:00:00.000Z",
		});
	});

	it("never throws, even when the value has no text form", () => {
		const bare = Object.assign(Object.create(null), {
			toJSON() {
				throw new Error("nope");
			},
		});
		expect(safeStringify(bare)).toBe(UNSERIALIZABLE);
	});

	it("writes a BigInt as its digits", () => {
		expect(safeStringify(5n)).toBe('"5"');
		expect(JSON.parse(safeStringify({ big: 10n }))).toEqual({ big: "10" });
	});

	it("gives text for values JSON has no form for", () => {
		expect(safeStringify(undefined)).toBe("undefined");
	});

	it("falls back to text when a toJSON throws", () => {
		const broken = {
			toJSON() {
				throw new Error("nope");
			},
		};
		expect(safeStringify(broken)).toBe("[object Object]");
	});
});
