import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MODULES_DIR = path.resolve(__dirname, "../../modules");
const CONSOLE_CALL = /\bconsole\.(log|info|warn|error|debug)\(/;
/** The call is on an `if (ADS_DEBUG)` line, or right inside such a block / one-line `if`. */
const DEBUG_GUARD = /if \(ADS_DEBUG\)/;
/** How far up a guard may be: a multi-line call inside `if (ADS_DEBUG) {` sits a few lines below. */
const GUARD_LOOKBACK_LINES = 3;

/** Lines that print to the console in production builds (ADS_DEBUG is false there). */
function unguardedConsoleLines(source: string): string[] {
	const lines = source.split("\n");
	return lines.flatMap((line, i) => {
		if (!CONSOLE_CALL.test(line)) return [];
		const context = lines.slice(Math.max(0, i - GUARD_LOOKBACK_LINES), i + 1);
		return context.some((l) => DEBUG_GUARD.test(l))
			? []
			: [`${i + 1}: ${line.trim()}`];
	});
}

describe("ad modules print only in debug builds", () => {
	const files = readdirSync(MODULES_DIR).filter((f) => f.endsWith(".js"));

	it("finds the modules", () => {
		expect(files.length).toBeGreaterThan(0);
	});

	it.each(files)("%s has no console call outside `if (ADS_DEBUG)`", (file) => {
		const source = readFileSync(path.join(MODULES_DIR, file), "utf8");
		expect(unguardedConsoleLines(source)).toEqual([]);
	});

	it("the check itself catches an unguarded call", () => {
		expect(
			unguardedConsoleLines('function a() {\n\tconsole.log("[GAM]", 1);\n}'),
		).toEqual(['2: console.log("[GAM]", 1);']);
	});
});
