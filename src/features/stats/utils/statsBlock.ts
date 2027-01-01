/**
 * The table asks for rows in blocks of a thousand and pages inside the loaded block: every
 * request counts towards a daily limit, and sorting needs all rows at hand. Page indexes start
 * at 0 and count over all rows; block numbers start at 1, as the backend's `page` does.
 */

/** Rows of one request and of the CSV file; also the backend's maximum for `pageSize`. */
export const BLOCK_ROWS = 1000;

/** «Rows» choices. Each divides `BLOCK_ROWS`, so a table page never lies in two blocks. */
export const PAGE_SIZES = [10, 25, 50, 100, 200, 500] as const;
export const DEFAULT_PAGE_SIZE = 25;
/** On a phone the rows stand one under another and make the page long. */
export const PHONE_PAGE_SIZE = 10;

/** The block that holds a table page. */
export function blockOf(pageIndex: number, pageSize: number): number {
	return Math.floor((pageIndex * pageSize) / BLOCK_ROWS) + 1;
}

/** The place of a table page inside its block. */
export function pageInBlock(pageIndex: number, pageSize: number): number {
	return pageIndex % (BLOCK_ROWS / pageSize);
}

/** The page nearest to `pageIndex` that lies in `block`: what loaded rows can show. */
export function clampToBlock(
	pageIndex: number,
	pageSize: number,
	block: number,
): number {
	const pagesInBlock = BLOCK_ROWS / pageSize;
	const first = (block - 1) * pagesInBlock;
	return Math.min(Math.max(pageIndex, first), first + pagesInBlock - 1);
}

/** The last page that has rows; the first one when there are none. */
export function lastPageIndex(totalRows: number, pageSize: number): number {
	return Math.max(0, Math.ceil(totalRows / pageSize) - 1);
}
