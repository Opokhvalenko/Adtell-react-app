import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { COLD_START_HINT_MS } from "./timing";

const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");

describe("the end of a page that loads", () => {
	it("index.css brings it back when the wake-up line comes", () => {
		const delays = [
			...css.matchAll(/animation:\s*page-end-back 0s (\d+)s forwards;/g),
		].map((match) => Number(match[1]) * 1000);
		expect(delays).toEqual([COLD_START_HINT_MS]);
	});
});
