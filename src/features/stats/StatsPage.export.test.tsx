import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NAV_TEXT } from "@/components/nav/navText";
import { ANALYTICS_SAVED_VIEWS } from "@/config/analytics";
import { useAuth } from "@/store/auth";
import { isDayRequest, statsAnswerFor } from "@/test/statsAnswer";
import { BOM, nextTask, readBytes, stubDownload } from "@/test/stubDownload";
import { STATS_ERROR_TEXT } from "./api";
import { COLUMNS_TEXT } from "./components/Controls";
import { EXPORT_NOTICE } from "./components/exportText";
import { PAGER_TEXT } from "./components/TablePager";
import StatsPage from "./StatsPage";
import type { StatRow } from "./types";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
/** Above the wait for quick choices, so a slow runner does not flake. */
const AFTER_DEBOUNCE = { timeout: 3000 };
const HEADER =
	'Day (UTC),Event,Adapter,Events,Bids,Wins,"eCPM, USD","Revenue, USD"';

const json = (status: number, body: unknown): Response =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});

const ROW: StatRow = {
	day: "2026-12-29",
	event: "bidWon",
	adapter: "адаптер🙂",
	count: 3,
	wins: 3,
	cpmAvg: 1.25,
};
const manyRows = (count: number): StatRow[] =>
	Array.from({ length: count }, (_, i) => ({
		...ROW,
		adapter: `row-${i + 1}`,
	}));

let rows: StatRow[];
let client: QueryClient;
let download: ReturnType<typeof stubDownload>;
/** What a request for the first thousand answers; `null`: the rows. */
let firstThousand: (() => Response | Promise<Response>) | null;
/** Every request but the chart's own. */
let asked: URL[];

const rowRequests = () =>
	asked.filter((url) => url.pathname === "/api/analytics/stats");

beforeEach(() => {
	rows = [ROW];
	firstThousand = null;
	asked = [];
	client = new QueryClient();
	download = stubDownload("blob:stats");
	localStorage.clear();
	useAuth.setState({ userId: null });
	vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://x");
		if (isDayRequest(url)) return json(HTTP_OK, []);
		asked.push(url);
		if (url.pathname === "/api/auth/refresh")
			return json(HTTP_UNAUTHORIZED, {});
		if (url.pathname === ANALYTICS_SAVED_VIEWS)
			return json(HTTP_OK, {
				items: [
					{
						id: "v1",
						name: "Same",
						groupBy: ["day", "event", "adapter"],
						metrics: ["count", "bids", "wins", "cpmAvg"],
					},
				],
			});
		if (url.pathname.endsWith("/line-items"))
			return json(HTTP_OK, {
				items: [
					{
						id: "ad-1",
						name: "=Зима",
						sizes: ["300x250"],
						active: true,
						createdAt: "2026-12-14T06:27:00.000Z",
					},
				],
			});
		if (firstThousand && url.searchParams.get("page") === "1")
			return firstThousand();
		return json(HTTP_OK, statsAnswerFor(String(input), rows));
	});
});
afterEach(() => {
	cleanup();
	download.restore();
	vi.unstubAllGlobals();
	useAuth.setState({ userId: null });
});

const csvButton = () => screen.getByRole("button", { name: "CSV" });
const copyButton = () =>
	screen.getByRole("button", { name: "Copy CSV to clipboard" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** The table has a sorting button of the same name. */
const winsColumn = () =>
	within(screen.getByRole("group", { name: COLUMNS_TEXT.legend })).getByRole(
		"button",
		{ name: /^Wins/ },
	);
const exportNotice = () => screen.getByTestId("export-notice");
const noticeLine = () => exportNotice().querySelector("output");
const said = (text: string | RegExp) =>
	waitFor(() => expect(noticeLine()).toHaveTextContent(text));
const signIn = () =>
	within(exportNotice()).queryByRole("button", { name: NAV_TEXT.signIn });

async function shown(): Promise<void> {
	await waitFor(() => expect(csvButton()).toBeEnabled(), AFTER_DEBOUNCE);
}

async function openPage(search = "") {
	const page = render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[`/stats${search}`]}>
				<StatsPage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
	await shown();
	return page;
}

/** Row 1,001 on screen, with the first thousand still in memory. */
async function openRow1001(search = "", all = manyRows(1001)) {
	rows = all;
	const page = await openPage(search);
	fireEvent.change(screen.getByRole("combobox", { name: PAGER_TEXT.rows }), {
		target: { value: "500" },
	});
	fireEvent.click(button(PAGER_TEXT.next));
	fireEvent.click(button(PAGER_TEXT.next));
	await screen.findByText("1,001–1,001 of 1,001", { exact: true });
	await shown();
	return page;
}

/** As after five minutes further on; `answer` is what asking for it again gives. */
function forgetFirstThousand(answer: typeof firstThousand): void {
	client.removeQueries({
		queryKey: ["stats"],
		predicate: ({ queryKey }) => queryKey[2] === 1,
	});
	asked = [];
	firstThousand = answer;
}

/** The reader stayed there so long that the first thousand left the memory. */
async function openWithoutFirstThousand(answer: typeof firstThousand) {
	const page = await openRow1001();
	forgetFirstThousand(answer);
	return page;
}

function held() {
	let resolve: (response: Response) => void = () => {};
	const promise = new Promise<Response>((r) => {
		resolve = r;
	});
	return {
		answer: () => promise,
		send: (response: Response) => act(async () => resolve(response)),
	};
}
const firstRows = () =>
	json(
		HTTP_OK,
		statsAnswerFor("/api/analytics/stats?page=1&pageSize=1000", rows),
	);

function pickRange(name: string): void {
	fireEvent.click(button(/Dates \(UTC\)/));
	fireEvent.click(button(name));
}

function stubClipboard(
	writeText: (text: string) => Promise<void> = async () => {},
) {
	const write = vi.fn(writeText);
	vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: write } });
	return write;
}

/** The bytes of the saved file, `index` from 0. */
const savedBytes = (index = 0) =>
	readBytes(download.createUrl.mock.calls[index][0]);
async function savedLines(index = 0): Promise<string[]> {
	const text = new TextDecoder().decode(await savedBytes(index));
	return text.split("\r\n");
}

describe("Stats CSV: the file", () => {
	it("has the words of the table, a BOM and CRLF, and asks the server for nothing", async () => {
		await openPage("?from=2026-12-28&to=2026-12-29");
		asked = [];
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.done);

		expect(download.clicked).toHaveLength(1);
		expect(download.clicked[0].download).toBe(
			"stats_2026-12-28_2026-12-29.csv",
		);
		const text = `${HEADER}\r\n2026-12-29,Bid won,адаптер🙂,3,3,3,1.25,0.004`;
		expect(Array.from(await savedBytes())).toEqual([
			...BOM,
			...new TextEncoder().encode(text),
		]);
		expect(asked).toEqual([]);
		// Beside its button in the page header, not down at the table
		expect(csvButton().closest("header")).toContainElement(exportNotice());
		await nextTask();
		expect(download.revokeUrl).toHaveBeenCalledWith("blob:stats");
	});

	it("follows Group by and the shown metrics", async () => {
		await openPage("?groupBy=event&metrics=count,wins");
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.done);
		expect(await savedLines()).toEqual([
			'Event,Events,Wins,"Revenue, USD"',
			"Bid won,3,3,0.004",
		]);
	});

	it("with every metric off has the groups and the revenue, as the table", async () => {
		const writeText = stubClipboard();
		await openPage("?groupBy=event&metrics=");
		expect(csvButton()).not.toHaveAttribute("aria-disabled");
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.done);
		const expected = ['Event,"Revenue, USD"', "Bid won,0.004"];
		expect(await savedLines()).toEqual(expected);

		fireEvent.click(copyButton());
		await said("CSV copied to the clipboard.");
		expect(writeText).toHaveBeenCalledWith(expected.join("\n"));
	});

	it("names own ads beside their ID; a name that is a formula is made harmless", async () => {
		useAuth.setState({ userId: "u1" });
		rows = [
			{ creativeId: "ad-1", count: 1, wins: 0, cpmAvg: null },
			{ creativeId: "house-1", count: 1, wins: 0, cpmAvg: null },
		];
		await openPage("?groupBy=creativeId&metrics=count");
		await screen.findByText("=Зима");
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.done);
		expect(await savedLines()).toEqual([
			'Creative ID,Ad,Events,"Revenue, USD"',
			"ad-1,'=Зима,1,0.000",
			"house-1,,1,0.000",
		]);
	});
});

describe("Stats CSV: more than 1,000 rows", () => {
	it("exactly 1,000 rows are the whole table", async () => {
		rows = manyRows(1000);
		await openPage();
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.done);
		expect(await savedLines()).toHaveLength(1001);
	});

	it("on row 1,001 the file still has the first 1,000, from memory, and says so", async () => {
		await openRow1001();
		asked = [];
		fireEvent.click(csvButton());
		await said("CSV has the first 1,000 of 1,001 rows.");
		const lines = await savedLines();
		expect(lines).toHaveLength(1001);
		expect(lines[1]).toContain("row-1,");
		expect(lines[1000]).toContain("row-1000,");
		expect(asked).toEqual([]);
	});

	it("asks once for the first thousand when it is no longer in memory", async () => {
		await openWithoutFirstThousand(null);
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.part(1000, 1001));
		expect(rowRequests()).toHaveLength(1);
		const params = rowRequests()[0].searchParams;
		expect(params.get("page")).toBe("1");
		expect(params.get("groupBy")).toBe("day,event,adapter");
		expect((await savedLines())[1]).toContain("row-1,");
	});

	it("asks again when the first thousand in memory is of an older count", async () => {
		rows = manyRows(1001);
		await openPage();
		fireEvent.change(screen.getByRole("combobox", { name: PAGER_TEXT.rows }), {
			target: { value: "500" },
		});
		fireEvent.click(button(PAGER_TEXT.next));
		rows = manyRows(1200);
		fireEvent.click(button(PAGER_TEXT.next));
		await screen.findByText("1,001–1,200 of 1,200", { exact: true });
		await shown();
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.part(1000, 1200));
	});

	it("Copy on row 1,001 takes the loaded rows and names them", async () => {
		const writeText = stubClipboard();
		await openRow1001();
		fireEvent.click(copyButton());
		await said("Copied rows 1,001–1,001 of 1,001.");
		const lines = writeText.mock.calls[0][0].split("\n");
		expect(lines).toHaveLength(2);
		// No BOM in the clipboard
		expect(lines[0]).toBe(HEADER);
		expect(lines[1]).toContain("row-1001,");
	});
});

describe("Stats CSV: while the first thousand is asked for", () => {
	it("the button stays focused and busy; another press sends nothing", async () => {
		const answer = held();
		await openWithoutFirstThousand(answer.answer);
		const csv = csvButton();
		csv.focus();
		// One act: no render between the presses, as with a fast double click
		act(() => {
			csv.click();
			csv.click();
		});
		expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.preparing);
		await waitFor(() => expect(csv).toHaveAttribute("aria-busy", "true"));
		expect(csv).toHaveAttribute("aria-disabled", "true");
		expect(csv).toBeEnabled();
		expect(csv).toHaveFocus();
		fireEvent.click(csv);
		await nextTask();
		expect(rowRequests()).toHaveLength(1);

		await answer.send(firstRows());
		await waitFor(() => expect(csv).not.toHaveAttribute("aria-disabled"));
		expect(download.clicked).toHaveLength(1);
	});

	it.each([
		["a 503", () => json(503, {}), STATS_ERROR_TEXT.unavailable],
		["a 429", () => json(429, {}), STATS_ERROR_TEXT.busy],
		["a 400", () => json(400, {}), STATS_ERROR_TEXT.range],
		["a wrong shape", () => json(HTTP_OK, []), STATS_ERROR_TEXT.unavailable],
		[
			"no network",
			() => Promise.reject(new TypeError("Failed to fetch")),
			STATS_ERROR_TEXT.unavailable,
		],
	])(
		"%s saves no file, is sent once and says why; the button works again",
		async (_, answer, reason) => {
			await openWithoutFirstThousand(answer);
			fireEvent.click(csvButton());
			await said(EXPORT_NOTICE.failed(reason));
			expect(download.clicked).toHaveLength(0);
			expect(rowRequests()).toHaveLength(1);
			await waitFor(() =>
				expect(csvButton()).not.toHaveAttribute("aria-disabled"),
			);
			expect(signIn()).toBeNull();
			// The rows on screen are not lost with it
			expect(screen.getByText("row-1001")).toBeVisible();

			// The same failure is announced again: the line changes at the press
			fireEvent.click(csvButton());
			expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.preparing);
			await said(EXPORT_NOTICE.failed(reason));
		},
	);

	it("offline it fails at once instead of waiting forever", async () => {
		await openWithoutFirstThousand(() =>
			Promise.reject(new TypeError("Failed to fetch")),
		);
		onlineManager.setOnline(false);
		try {
			fireEvent.click(csvButton());
			await said(EXPORT_NOTICE.failed(STATS_ERROR_TEXT.unavailable));
		} finally {
			onlineManager.setOnline(true);
		}
	});

	it("a session gone offers Sign in after the text; Copy takes it away", async () => {
		stubClipboard();
		useAuth.setState({ isLoggedIn: true, isLoading: false });
		await openWithoutFirstThousand(() => json(HTTP_UNAUTHORIZED, {}));
		fireEvent.click(csvButton());
		await said(
			"CSV not downloaded: your session has expired. Please sign in again.",
		);
		expect(signIn()).toBeVisible();
		// Beside the polite line, not inside it: the line reads only the message
		expect(noticeLine()?.querySelector("button")).toBeNull();
		fireEvent.click(copyButton());
		await said(/^Copied rows/);
		expect(signIn()).toBeNull();

		fireEvent.click(csvButton());
		await waitFor(() => expect(signIn()).toBeVisible());
		fireEvent.click(signIn() as HTMLElement);
		expect(useAuth.getState().isLoggedIn).toBe(false);
	});

	it("a new range keeps the file of the pressed one, without a notice", async () => {
		const answer = held();
		await openWithoutFirstThousand(answer.answer);
		fireEvent.click(csvButton());
		await waitFor(() => expect(rowRequests()).toHaveLength(1));
		const { searchParams: pressed } = rowRequests()[0];
		pickRange("Yesterday");
		expect(noticeLine()).toHaveTextContent("");
		// Its rows are loading, yet the busy button stays enabled and keeps the focus
		expect(csvButton()).toBeEnabled();
		expect(csvButton()).toHaveAttribute("aria-disabled", "true");

		await answer.send(firstRows());
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		expect(download.clicked[0].download).toBe(
			`stats_${pressed.get("from")}_${pressed.get("to")}.csv`,
		);
		await waitFor(() => expect(csvButton()).not.toHaveAttribute("aria-busy"));
		expect(noticeLine()).toHaveTextContent("");
	});

	it("a failure under a new range says nothing", async () => {
		const answer = held();
		await openWithoutFirstThousand(answer.answer);
		fireEvent.click(csvButton());
		await waitFor(() => expect(rowRequests()).toHaveLength(1));
		pickRange("Yesterday");
		await answer.send(json(503, {}));
		await waitFor(() => expect(csvButton()).not.toHaveAttribute("aria-busy"));
		expect(noticeLine()).toHaveTextContent("");
		expect(download.clicked).toHaveLength(0);
	});

	it("names of an account that signed out meanwhile are left out of the file", async () => {
		useAuth.setState({ userId: "u1" });
		const answer = held();
		rows = manyRows(1001).map((row) => ({ ...row, creativeId: "ad-1" }));
		await openRow1001("?groupBy=adapter,creativeId", rows);
		await screen.findByText("=Зима");
		forgetFirstThousand(answer.answer);
		fireEvent.click(csvButton());
		await waitFor(() => expect(rowRequests()).toHaveLength(1));
		act(() => useAuth.setState({ userId: "u2" }));
		await answer.send(firstRows());
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		const lines = await savedLines();
		expect(lines[0]).toContain("Creative ID,Ad,");
		expect(lines[1]).toContain(",ad-1,,");
	});

	it("the file has the metrics of the press; back to them, the notice shows", async () => {
		const answer = held();
		await openWithoutFirstThousand(answer.answer);
		fireEvent.click(csvButton());
		await waitFor(() => expect(rowRequests()).toHaveLength(1));
		fireEvent.click(winsColumn());
		expect(noticeLine()).toHaveTextContent("");
		fireEvent.click(winsColumn());
		await answer.send(firstRows());
		await said(EXPORT_NOTICE.part(1000, 1001));
		expect((await savedLines())[0]).toBe(HEADER);
	});

	it("saves the file even if the page is left meanwhile", async () => {
		const answer = held();
		const { unmount } = await openWithoutFirstThousand(answer.answer);
		fireEvent.click(csvButton());
		await waitFor(() => expect(rowRequests()).toHaveLength(1));
		unmount();
		await answer.send(firstRows());
		await waitFor(() => expect(download.clicked).toHaveLength(1));
		expect(await savedLines()).toHaveLength(1001);
	});
});

describe("Stats CSV: the notice", () => {
	it("a file that cannot be saved says so, and the next press works", async () => {
		download.createUrl.mockImplementationOnce(() => {
			throw new Error("quota");
		});
		await openPage();
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.failed(STATS_ERROR_TEXT.unavailable));
		expect(download.clicked).toHaveLength(0);
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.done);
		expect(download.clicked).toHaveLength(1);
	});

	it("goes with a new range or metric, stays with the same saved view", async () => {
		useAuth.setState({ userId: "u1" });
		await openPage();
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.done);
		const views = screen.getByRole("combobox", { name: "Saved views" });
		const same = await within(views).findByRole("option", { name: "Same" });
		fireEvent.change(views, { target: { value: same.getAttribute("value") } });
		expect(noticeLine()).toHaveTextContent(EXPORT_NOTICE.done);

		fireEvent.click(winsColumn());
		expect(noticeLine()).toHaveTextContent("");
		fireEvent.click(csvButton());
		await said(EXPORT_NOTICE.done);
		pickRange("Yesterday");
		expect(noticeLine()).toHaveTextContent("");
		await shown();
	});

	it("says so when the clipboard is not available", async () => {
		stubClipboard(() => Promise.reject(new Error("denied")));
		await openPage();
		fireEvent.click(copyButton());
		await said("The clipboard is not available here.");
	});

	it("a copy that ends under other metrics says nothing", async () => {
		let copied: () => void = () => {};
		stubClipboard(
			() =>
				new Promise<void>((resolve) => {
					copied = resolve;
				}),
		);
		await openPage();
		fireEvent.click(copyButton());
		fireEvent.click(winsColumn());
		await act(async () => copied());
		expect(noticeLine()).toHaveTextContent("");
	});
});
