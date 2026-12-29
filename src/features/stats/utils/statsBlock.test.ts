import { describe, expect, it } from "vitest";
import {
	BLOCK_ROWS,
	blockOf,
	clampToBlock,
	lastPageIndex,
	PAGE_SIZES,
	pageInBlock,
} from "./statsBlock";

describe("statsBlock", () => {
	it.each(PAGE_SIZES)("pages of %i show every row once, in order", (size) => {
		const total = 2500;
		const seen: number[] = [];
		for (let page = 0; page <= lastPageIndex(total, size); page++) {
			const start =
				(blockOf(page, size) - 1) * BLOCK_ROWS + pageInBlock(page, size) * size;
			for (let row = start; row < Math.min(start + size, total); row++)
				seen.push(row);
		}
		expect(seen).toEqual(Array.from({ length: total }, (_, i) => i));
	});

	it("rows 1,000 and 1,001 are in different blocks", () => {
		expect(blockOf(39, 25)).toBe(1);
		expect(pageInBlock(39, 25)).toBe(39);
		expect(blockOf(40, 25)).toBe(2);
		expect(pageInBlock(40, 25)).toBe(0);
	});

	it("keeps a page inside the loaded block", () => {
		expect(clampToBlock(40, 25, 1)).toBe(39);
		expect(clampToBlock(39, 25, 2)).toBe(40);
		expect(clampToBlock(41, 25, 2)).toBe(41);
		expect(clampToBlock(0, 500, 3)).toBe(4);
	});

	it.each([
		[0, 0],
		[1, 0],
		[25, 0],
		[26, 1],
		[1000, 39],
		[1001, 40],
		[2500, 99],
	])("the last page of %i rows by 25 is %i", (total, last) => {
		expect(lastPageIndex(total, 25)).toBe(last);
	});
});
