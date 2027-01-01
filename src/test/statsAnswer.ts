import type { StatRow } from "../features/stats/types";

/**
 * What `GET /api/analytics/stats` answers with `page` and `pageSize`: that part of the rows, totals
 * of all. The backend always sends `bids`; a row that does not name them has one for each win.
 */
export function statsAnswer(
	given: readonly StatRow[],
	page = 1,
	pageSize = 1000,
) {
	const rows = given.map((row) => ({ bids: row.wins ?? 0, ...row }));
	const wins = rows.reduce((sum, row) => sum + (row.wins ?? 0), 0);
	const paid = rows.reduce(
		(sum, row) => sum + (row.cpmAvg ?? 0) * (row.wins ?? 0),
		0,
	);
	return {
		rows: rows.slice((page - 1) * pageSize, page * pageSize),
		page,
		pageSize,
		totalRows: rows.length,
		totals: {
			count: rows.reduce((sum, row) => sum + (row.count ?? 0), 0),
			bids: rows.reduce((sum, row) => sum + (row.bids ?? 0), 0),
			wins,
			cpmAvg: wins > 0 ? paid / wins : null,
		},
	};
}

/** The same, for the page the request URL asks for. */
export function statsAnswerFor(url: string, rows: readonly StatRow[]) {
	const params = new URL(url, "http://x").searchParams;
	return statsAnswer(
		rows,
		Number(params.get("page")),
		Number(params.get("pageSize")),
	);
}

/** Written out: Playwright reads this file too, without the app's `@/` paths. */
const STATS_PATH = "/api/analytics/stats";

/** The chart's own request: the same path as the table's, without a page; it answers a plain list. */
export function isDayRequest(url: URL): boolean {
	return url.pathname === STATS_PATH && !url.searchParams.has("pageSize");
}
