import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RealFunction = globalThis.Function;
let constructed: unknown[][] = [];

/** Counts `new Function(…)`: the eval probe the site CSP reports as a violation. */
function watchFunctionConstructor() {
	globalThis.Function = new Proxy(RealFunction, {
		construct(target, args) {
			constructed.push(args);
			return Reflect.construct(target, args);
		},
	});
}

async function buildAndParseObjectSchema() {
	const { z } = await import("zod");
	z.object({ email: z.string() }).parse({ email: "a@b.c" });
}

describe("zodConfig", () => {
	beforeEach(() => {
		constructed = [];
		// a fresh Zod each time: its eval probe result is cached per module instance
		vi.resetModules();
		watchFunctionConstructor();
	});

	afterEach(() => {
		globalThis.Function = RealFunction;
	});

	it("without it, building an object schema probes `new Function` (the CSP violation)", async () => {
		await buildAndParseObjectSchema();
		expect(constructed.length).toBeGreaterThan(0);
	});

	it("with it, building and parsing an object schema never calls `new Function`", async () => {
		await import("./zodConfig");
		await buildAndParseObjectSchema();
		expect(constructed).toEqual([]);
	});

	it("is the first import of main.tsx, before any module that builds a schema", () => {
		const main = readFileSync(resolve(__dirname, "../main.tsx"), "utf8");
		const firstImport = main.match(/^import\s.*$/m)?.[0];
		expect(firstImport).toBe('import "@/lib/zodConfig";');
	});
});
