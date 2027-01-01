import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOAD_ERROR_TEXT } from "@/components/loadErrorText";
import { NAV_TEXT } from "@/components/nav/navText";
import { OFFLINE_TEXT } from "@/components/wakeUpText";
import { WINS_NOTE } from "@/features/advertise/text";
import { useAuth } from "@/store/auth";
import { isDayRequest, statsAnswerFor } from "@/test/statsAnswer";
import { CHART_TEXT } from "./components/chartText";
import { FILTER_TEXT } from "./components/filterText";
import { TABLE_TEXT } from "./components/tableText";
import { TILE_TEXT } from "./components/tileText";
import { UPDATING_TEXT } from "./components/UpdatingSign";
import StatsPage from "./StatsPage";
import type { StatRow } from "./types";
import { addDays, utcToday } from "./utils/dates";

vi.mock("./components/DayBars", () => ({ DayBars: () => null }));

const HTTP_BAD_REQUEST = 400;
const AFTER_DEBOUNCE = { timeout: 3000 };
const today = utcToday();
const yesterday = addDays(today, -1);

/** As on the live site: Prebid sends a bid and its win apart, an AdTell ad only the win. */
const EVENTS = [
	{ event: "auctionInit", adapter: "prebid", count: 40, bids: 0, wins: 0 },
	{ event: "bidResponse", adapter: "prebid", count: 60, bids: 60, wins: 0 },
	{ event: "bidWon", adapter: "adtell", count: 30, bids: 30, wins: 30 },
	{ event: "bidWon", adapter: "prebid", count: 15, bids: 0, wins: 15 },
].map((row) => ({ ...row, cpmAvg: row.wins > 0 ? 2 : null }));
const ROWS: StatRow[] = EVENTS.map((row) => ({ ...row, day: today }));

const mockFetch = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status });
let rows: StatRow[];
let answerDays: (url: URL) => Response | Promise<Response>;

const urls = () =>
	mockFetch.mock.calls.map(([input]) => new URL(String(input), "http://x"));
const matches = (url: URL) => (row: StatRow) =>
	(["event", "adapter"] as const).every((key) => {
		const wanted = url.searchParams.get(key);
		return wanted === null || row[key] === wanted;
	});

function openPage(search = ""): QueryClient {
	const client = new QueryClient();
	render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={[`/stats${search}`]}>
				<StatsPage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
	return client;
}
/** Number and hint of a card. */
function card(label: string): string[] {
	const list = screen.getByRole("list", { name: TILE_TEXT.list });
	const [, ...rest] = Array.from(
		within(list).getByText(label).parentElement?.children ?? [],
		(part) => part.textContent ?? "",
	);
	return rest;
}
const cardSays = (label: string, value: string, hint = "") =>
	waitFor(() => expect(card(label)).toEqual([value, hint]), AFTER_DEBOUNCE);
/** The cells of one column of the table, top to bottom. */
function columnOf(name: string): (string | null)[] {
	const at = screen
		.getAllByRole("columnheader")
		.findIndex((header) => header.textContent === name);
	return screen
		.getAllByRole("row")
		.slice(1)
		.map((row) => within(row).getAllByRole("cell")[at].textContent);
}
const chooseEvent = (value: string) =>
	fireEvent.change(screen.getByRole("combobox", { name: FILTER_TEXT.event }), {
		target: { value },
	});

beforeEach(() => {
	useAuth.setState({ userId: null });
	rows = ROWS;
	answerDays = (url) => json(rows.filter(matches(url)));
	mockFetch.mockReset();
	mockFetch.mockImplementation(async (input) => {
		const url = new URL(String(input), "http://x");
		if (isDayRequest(url)) return answerDays(url);
		return json(statsAnswerFor(String(input), rows.filter(matches(url))));
	});
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("Statistics: the cards", () => {
	it("count auctions, bids and wins with two requests in all", async () => {
		openPage();
		await cardSays("Auctions", "40");
		expect(card("Bids")).toEqual(["90", ""]);
		expect(card("Wins")).toEqual(["45", ""]);
		expect(card("Revenue, USD")).toEqual(["0.090", ""]);
		expect(urls()).toHaveLength(2);
	});

	it("a filter by event: Auctions and Bids say why they have no number, and come back", async () => {
		openPage();
		await cardSays("Auctions", "40");
		chooseEvent("bidWon");
		await cardSays("Bids", "—", TILE_TEXT.noEventFilter);
		expect(card("Auctions")).toEqual(["—", TILE_TEXT.noFiltersOnly]);
		expect(card("Wins")).toEqual(["45", ""]);
		// The table agrees with the card
		expect(columnOf("Bids")).toEqual(["—", "—"]);
		chooseEvent("");
		await cardSays("Auctions", "40");
		await cardSays("Bids", "90");
	});

	it("a filter by partner keeps the bids; fewer than the wins are said to be lost", async () => {
		rows = ROWS.filter((row) => row.event !== "bidResponse");
		openPage("?adapter=prebid&groupBy=adapter");
		await cardSays("Bids", "0", TILE_TEXT.bidsLost);
		expect(card("Auctions")).toEqual(["—", TILE_TEXT.noFiltersOnly]);
	});

	it("by event a row has no 0 bids beside wins", async () => {
		openPage("?groupBy=event,adapter");
		await cardSays("Bids", "90");
		expect(columnOf("Bids")).toEqual(["0", "60", "30", "—"]);
	});

	it("an old link without Bids has the card, not the column", async () => {
		openPage("?metrics=count,wins,cpmAvg");
		await cardSays("Bids", "90");
		expect(
			screen.getAllByRole("columnheader").map((h) => h.textContent),
		).not.toContain("Bids");
	});

	it("a failed chart leaves only Auctions without a number", async () => {
		answerDays = () => json({}, HTTP_BAD_REQUEST);
		openPage();
		await cardSays("Bids", "90");
		expect(card("Auctions")).toEqual(["—", ""]);
	});

	it("sorted by Bids an unknown number stands below 0", async () => {
		// Mixed on purpose: a comparison that calls both «less» would leave them mixed
		const mixed = [
			["bidWon", 0, 5],
			["noBid", 0, 0],
			["bidWon", 0, 6],
			["auctionInit", 0, 0],
			["bidResponse", 60, 0],
			["bidWon", 0, 7],
			["auctionEnd", 0, 0],
		] as const;
		rows = mixed.map(([event, bids, wins], i) => ({
			day: today,
			event,
			adapter: `partner-${i}`,
			count: 9,
			bids,
			wins,
			cpmAvg: wins > 0 ? 2 : null,
		}));
		openPage("?groupBy=event,adapter");
		await cardSays("Wins", "18");
		const sort = () =>
			fireEvent.click(
				within(screen.getAllByRole("columnheader")[3]).getByRole("button"),
			);
		sort();
		expect(columnOf("Bids")).toEqual(["60", "0", "0", "0", "—", "—", "—"]);
		sort();
		expect(columnOf("Bids")).toEqual(["—", "—", "—", "0", "0", "0", "60"]);
	});

	it("days asked again in vain leave no older number in Auctions", async () => {
		const client = openPage();
		await cardSays("Auctions", "40");
		answerDays = () => json({}, HTTP_BAD_REQUEST);
		await act(() => client.refetchQueries({ queryKey: ["stats-days"] }));
		await cardSays("Auctions", "—");
		expect(card("Bids")).toEqual(["90", ""]);
	});

	it("while the table still has the old dates, Auctions does not have the new ones", async () => {
		openPage();
		await cardSays("Auctions", "40");
		let answerTable = () => {};
		const held = new Promise<void>((done) => {
			answerTable = done;
		});
		mockFetch.mockImplementation(async (input) => {
			const url = new URL(String(input), "http://x");
			if (isDayRequest(url)) return json([{ ...ROWS[0], count: 7 }]);
			await held;
			return json(statsAnswerFor(String(input), ROWS));
		});
		fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
		fireEvent.click(screen.getByRole("button", { name: "Today" }));
		await cardSays("Auctions", "—");
		expect(card("Wins")).toEqual(["45", ""]);
		answerTable();
		await cardSays("Auctions", "7");
	});

	describe("the note about wins and auctions", () => {
		const note = () => screen.getByText(WINS_NOTE);

		it("is there before the numbers, and stays with them", async () => {
			openPage();
			expect(note()).not.toHaveClass("invisible");
			await cardSays("Auctions", "40");
			expect(note()).not.toHaveClass("invisible");
		});

		it("is hidden from the start with a filter: no auctions to compare", async () => {
			openPage("?adapter=adtell");
			expect(note()).toHaveClass("invisible");
			await cardSays("Auctions", "—", TILE_TEXT.noFiltersOnly);
			expect(note()).toHaveClass("invisible");
		});

		it("is hidden when the chart's rows could not be loaded", async () => {
			answerDays = () => json({}, HTTP_BAD_REQUEST);
			openPage();
			await cardSays("Wins", "45");
			await waitFor(() => expect(note()).toHaveClass("invisible"));
		});
	});

	it("new dates: «Updating…» stands above the cards while they have the old numbers", async () => {
		openPage();
		await cardSays("Wins", "45");
		mockFetch.mockImplementation(() => new Promise(() => {}));
		fireEvent.click(screen.getByRole("button", { name: /Dates \(UTC\)/ }));
		fireEvent.click(screen.getByRole("button", { name: "Yesterday" }));
		const signs = await screen.findAllByText(UPDATING_TEXT);
		const cards = screen.getByRole("list", { name: TILE_TEXT.list });
		expect(
			signs[0].compareDocumentPosition(cards) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		).toBeTruthy();
		expect(card("Wins")[0]).toBe("45");
	});

	describe("when the table could not be loaded, above the cards", () => {
		const said = () => screen.getByText(FILTER_TEXT.totalsFailed);
		// The table has the second one
		const action = () =>
			screen.getAllByRole("button", { name: LOAD_ERROR_TEXT.retry })[0];
		let status: number;
		beforeEach(() => {
			status = HTTP_BAD_REQUEST;
			mockFetch.mockImplementation(async (input) => {
				const url = new URL(String(input), "http://x");
				if (isDayRequest(url)) return answerDays(url);
				return status === 200
					? json(statsAnswerFor(String(input), rows.filter(matches(url))))
					: json({}, status);
			});
		});

		it("it says so and «Try again» brings the numbers, with the focus on the title", async () => {
			openPage();
			await screen.findByText(FILTER_TEXT.totalsFailed);
			expect(screen.getByText(WINS_NOTE)).toHaveClass("invisible");
			expect(screen.queryByText(FILTER_TEXT.noneOn)).toBeNull();
			const button = action();
			button.focus();
			status = 200;
			fireEvent.click(button);
			expect(button).toHaveAttribute("aria-disabled", "true");
			await cardSays("Wins", "45");
			expect(screen.queryByText(FILTER_TEXT.totalsFailed)).toBeNull();
			expect(screen.getByText(FILTER_TEXT.noneOn)).toBeVisible();
			expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
		});

		it("the filters stay named, and a retry without a network says so", async () => {
			openPage("?adapter=adtell");
			await screen.findByText(FILTER_TEXT.totalsFailed);
			expect(screen.getByText(FILTER_TEXT.countOn(1))).toBeVisible();
			const line = said();
			try {
				act(() => onlineManager.setOnline(false));
				fireEvent.click(action());
				await waitFor(() => expect(line).toHaveTextContent(OFFLINE_TEXT));
				status = 200;
			} finally {
				act(() => onlineManager.setOnline(true));
			}
			await cardSays("Wins", "30");
		});

		it("a retry that ends in a 401 keeps its button and focus as «Sign in»", async () => {
			openPage();
			await screen.findByText(FILTER_TEXT.totalsFailed);
			const button = action();
			button.focus();
			status = 401;
			fireEvent.click(button);
			await waitFor(() => expect(button).toHaveTextContent(NAV_TEXT.signIn));
			expect(button).toHaveFocus();
			const endExpiredSession = vi.fn();
			act(() => useAuth.setState({ endExpiredSession }));
			fireEvent.click(button);
			expect(endExpiredSession).toHaveBeenCalledOnce();
		});
	});

	it("a failed table leaves no number of an earlier answer", async () => {
		const client = openPage();
		await cardSays("Auctions", "40");
		mockFetch.mockImplementation(async (input) => {
			const url = new URL(String(input), "http://x");
			return isDayRequest(url) ? answerDays(url) : json({}, HTTP_BAD_REQUEST);
		});
		await act(() => client.refetchQueries({ queryKey: ["stats"] }));
		await screen.findByRole("alert");
		for (const label of [TILE_TEXT.auctions, "Bids", "Wins"])
			expect(card(label)).toEqual(["—", ""]);
	});
});

describe("Statistics: many rows by day and event", () => {
	/** `count` rows, half of them yesterday's, half today's, one auction in each. */
	const manyDays = (count: number): StatRow[] =>
		Array.from({ length: count }, (_, i) => ({
			day: i < count / 2 ? yesterday : today,
			event: "auctionInit",
			count: 1,
			wins: 0,
			cpmAvg: null,
		}));
	const chart = () => screen.getByRole("region", { name: CHART_TEXT.title });
	const dayTexts = () =>
		within(chart())
			.queryAllByRole("listitem")
			.map((li) => li.textContent);

	it("more than 100: the last day is there, and all of them count", async () => {
		answerDays = () => json(manyDays(150));
		openPage();
		await cardSays("Auctions", "150");
		await waitFor(() => expect(dayTexts()).toHaveLength(3));
		expect(dayTexts()[2]).toContain("Events 75,");
		expect(within(chart()).queryByText(CHART_TEXT.incomplete)).toBeNull();
	});

	it("1,000: the chart says days may be missing, and Auctions has no number", async () => {
		answerDays = () => json(manyDays(1000));
		openPage();
		expect(
			await within(chart()).findByText(CHART_TEXT.incomplete),
		).toBeVisible();
		await cardSays("Auctions", "—", TILE_TEXT.fewerDays);
		expect(card("Bids")).toEqual(["90", ""]);
	});
});

describe("Statistics: the line above the cards", () => {
	const cardsList = () => screen.getByRole("list", { name: TILE_TEXT.list });
	/** Everything that stands above the cards. */
	const isAbove = (el: HTMLElement) =>
		Boolean(
			el.compareDocumentPosition(cardsList()) &
				Node.DOCUMENT_POSITION_FOLLOWING,
		);
	const resetAbove = () =>
		screen.queryAllByRole("button", { name: FILTER_TEXT.reset }).find(isAbove);

	it("says that filters are on; «Reset filters» there takes them away and gives the focus to the title", async () => {
		openPage("?event=bidWon&adapter=prebid");
		expect(screen.getByText(FILTER_TEXT.countOn(2))).toBeVisible();
		await cardSays("Wins", "15");
		fireEvent.click(resetAbove() ?? document.body);
		expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
		expect(await screen.findByText(FILTER_TEXT.noneOn)).toBeVisible();
		expect(resetAbove()).toBeUndefined();
		await cardSays("Wins", "45");
	});

	it("one ad alone is named and not counted as well; with another filter it is", async () => {
		openPage("?creativeId=a1");
		expect(screen.getByText(/Only the ad «a1»/)).toBeVisible();
		expect(resetAbove()).toBeUndefined();
		expect(screen.queryByText(FILTER_TEXT.countOn(1))).toBeNull();
		chooseEvent("bidWon");
		expect(
			await screen.findByText(
				FILTER_TEXT.countOn(2),
				undefined,
				AFTER_DEBOUNCE,
			),
		).toBeVisible();
		expect(screen.getByText(/Only the ad «a1»/)).toBeVisible();
	});

	it("the page goes from dates to cards, chart, choices and table", async () => {
		openPage();
		await cardSays("Auctions", "40");
		const blocks = [
			screen.getByRole("heading", { level: 1 }),
			screen.getByRole("button", { name: /Dates \(UTC\)/ }),
			cardsList(),
			screen.getByRole("region", { name: CHART_TEXT.title }),
			screen.getByRole("combobox", { name: "Saved views" }),
			screen.getByRole("combobox", { name: FILTER_TEXT.event }),
			screen.getByRole("group", { name: "Group by" }),
			screen.getByRole("group", { name: "Columns" }),
			screen.getByRole("region", { name: TABLE_TEXT.frame }),
		];
		const all = Array.from(document.querySelectorAll("*"));
		const places = blocks.map((block) => all.indexOf(block));
		expect(places).toEqual([...places].sort((a, b) => a - b));
	});
});
