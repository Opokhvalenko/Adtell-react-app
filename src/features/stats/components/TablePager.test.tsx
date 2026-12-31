import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PAGER_TEXT, TablePager } from "./TablePager";

const PAGE_SIZE = 25;
const LAST_PAGE = 2;

function pressBoth(pageIndex: number, waiting: boolean): number[] {
	const onPage = vi.fn<(index: number) => void>();
	render(
		<TablePager
			pageIndex={pageIndex}
			pageSize={PAGE_SIZE}
			totalRows={PAGE_SIZE * (LAST_PAGE + 1)}
			waiting={waiting}
			turningPage={false}
			onPage={onPage}
			onPageSize={vi.fn()}
		/>,
	);
	for (const name of [PAGER_TEXT.previous, PAGER_TEXT.next])
		fireEvent.click(screen.getByRole("button", { name }));
	return onPage.mock.calls.map(([index]) => index);
}

describe("TablePager", () => {
	it.each([
		["the first page", 0, false, [1]],
		["a page between", 1, false, [0, LAST_PAGE]],
		["the last page", LAST_PAGE, false, [1]],
		["rows on their way", 1, true, []],
	])("%s: asks only for pages there are", (_, pageIndex, waiting, asked) => {
		expect(pressBoth(pageIndex, waiting)).toEqual(asked);
	});
});
