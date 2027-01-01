import { QueryClientProvider } from "@tanstack/react-query";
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
import { forgetUserQueries, queryClient } from "@/lib/query";
import { useAuth } from "@/store/auth";
import { isDayRequest, statsAnswer } from "@/test/statsAnswer";
import { GROUP_LABELS } from "./constants/eventNames";
import StatsPage from "./StatsPage";

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const LIST = "/adserver/line-items";

const ROWS = [
	{ creativeId: "ad-1", count: 9, wins: 1000, cpmAvg: 1 },
	{ creativeId: "house-1", count: 8, wins: 0, cpmAvg: null },
	{ creativeId: "ad-2", count: 7, wins: 2000, cpmAvg: 1.5 },
];

const ad = (id: string, name: string) => ({
	id,
	name,
	sizes: ["300x250"],
	active: true,
	createdAt: "2026-12-14T06:27:00.000Z",
});

/** What the list of ads answers; every request for it is counted. */
let ads: () => Response | Promise<Response>;
let adRequests = 0;

function json(body: unknown, status = HTTP_OK): Response {
	return new Response(JSON.stringify(body), { status });
}

function renderPage(search = "?groupBy=creativeId") {
	return render(
		<QueryClientProvider client={queryClient}>
			<MemoryRouter initialEntries={[`/stats${search}`]}>
				<StatsPage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

/** The cells of one column, top to bottom. */
const cellsOf = (index: number) =>
	screen
		.getAllByRole("row")
		.slice(1)
		.map((row) => within(row).getAllByRole("cell")[index].textContent);
const REVENUE_COLUMN = 5;

beforeEach(() => {
	queryClient.clear();
	adRequests = 0;
	ads = () => json({ items: [ad("ad-1", "Winter sale"), ad("ad-2", "Boots")] });
	useAuth.setState({ userId: "u1" });
	vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://x");
		if (url.pathname.endsWith(LIST)) {
			adRequests += 1;
			return ads();
		}
		if (url.pathname.endsWith("/analytics/stats"))
			return json(isDayRequest(url) ? [] : statsAnswer(ROWS));
		return json({}, HTTP_NOT_FOUND);
	});
});
afterEach(() => {
	cleanup();
	queryClient.clear();
	vi.unstubAllGlobals();
	useAuth.setState({ userId: null });
});

describe("Stats: revenue", () => {
	it("stands in every row and in a card with the total", async () => {
		renderPage();
		await screen.findByText("ad-1");
		expect(cellsOf(REVENUE_COLUMN)).toEqual(["1.000", "0.000", "3.000"]);
		expect(screen.getByText("4.000")).toBeVisible();
	});

	it("the first press on its header puts the dearest row first", async () => {
		renderPage();
		await screen.findByText("ad-1");
		fireEvent.click(screen.getByRole("button", { name: "Revenue, USD" }));
		expect(cellsOf(REVENUE_COLUMN)).toEqual(["3.000", "1.000", "0.000"]);
	});

	it("stays when every metric is switched off", async () => {
		renderPage("?groupBy=creativeId&metrics=");
		await screen.findByText("ad-1");
		expect(
			screen.getAllByRole("columnheader").map((h) => h.textContent),
		).toEqual(["Creative ID", "Revenue, USD"]);
	});
});

describe("Stats: names of own ads", () => {
	it("an own ad has its name above its ID, another ad only the ID", async () => {
		renderPage();
		const name = await screen.findByText("Winter sale");
		const [cell] = within(name.closest("tr") ?? document.body).getAllByRole(
			"cell",
		);
		expect(
			Array.from(cell.querySelectorAll("span span"), (e) => e.textContent),
		).toEqual(["Winter sale", "ad-1"]);
		expect(cellsOf(0)[1]).toBe("house-1");
	});

	it("the column sorts by what is read first: the name, else the ID", async () => {
		renderPage();
		await screen.findByText("Winter sale");
		const header = screen.getByRole("columnheader", { name: "Creative ID" });
		fireEvent.click(within(header).getByRole("button"));
		await waitFor(() =>
			expect(cellsOf(0)).toEqual(["Bootsad-2", "house-1", "Winter salead-1"]),
		);
	});

	it("names that come after the column was sorted put the rows in their order", async () => {
		let answer: (response: Response) => void = () => {};
		ads = () =>
			new Promise<Response>((resolve) => {
				answer = resolve;
			});
		renderPage();
		await screen.findByText("ad-1");
		const header = screen.getByRole("columnheader", { name: "Creative ID" });
		fireEvent.click(within(header).getByRole("button"));
		expect(cellsOf(0)).toEqual(["ad-1", "ad-2", "house-1"]);
		answer(json({ items: [ad("ad-1", "Winter sale"), ad("ad-2", "Boots")] }));
		await screen.findByText("Winter sale");
		expect(cellsOf(0)).toEqual(["Bootsad-2", "house-1", "Winter salead-1"]);
	});

	it("the list is asked for only when the rows are by Creative ID or one ad is chosen", async () => {
		renderPage("?groupBy=day");
		await screen.findByText("4.000");
		expect(adRequests).toBe(0);
		const group = screen.getByRole("group", { name: "Group by" });
		fireEvent.click(
			within(group).getByRole("button", { name: GROUP_LABELS.creativeId }),
		);
		expect(await screen.findByText("Winter sale")).toBeVisible();
		expect(adRequests).toBe(1);
	});

	it("one chosen ad is named under the title; «Show all ads» takes only its filter away", async () => {
		renderPage("?groupBy=day&creativeId=ad-1&adapter=adtell");
		expect(await screen.findByText(/Only the ad «Winter sale»/)).toBeVisible();
		expect(adRequests).toBe(1);
		fireEvent.click(screen.getByRole("button", { name: "Show all ads" }));
		await waitFor(() => expect(screen.queryByText(/Only the ad/)).toBeNull());
		expect(screen.getByRole("textbox", { name: "Creative ID" })).toHaveValue(
			"",
		);
		expect(screen.getByRole("combobox", { name: "Adapter" })).toHaveValue(
			"adtell",
		);
		expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
	});

	it.each([
		["was deleted", () => json({ items: [ad("ad-2", "Boots")] })],
		["has no name: the list failed", () => json({}, HTTP_NOT_FOUND)],
	])("a chosen ad that %s: its ID stands there", async (_, answer) => {
		ads = answer;
		renderPage("?groupBy=day&creativeId=ad-1");
		await waitFor(() => expect(adRequests).toBe(1));
		await waitFor(() => expect(queryClient.isFetching()).toBe(0));
		expect(screen.getByText(/Only the ad «ad-1»/)).toBeVisible();
	});

	it("no chosen ad: no such line", async () => {
		renderPage();
		await screen.findByText("Winter sale");
		expect(screen.queryByText(/Only the ad/)).toBeNull();
	});

	it("without an account there is no list to ask for", async () => {
		useAuth.setState({ userId: null });
		renderPage();
		await screen.findByText("ad-1");
		expect(adRequests).toBe(0);
	});

	it.each([
		["fails", () => json({ message: "no" }, HTTP_NOT_FOUND)],
		["is empty", () => json({ items: [] })],
		["cannot be read", () => json({ items: "x" })],
	])("the list %s: the IDs stay, no error", async (_, answer) => {
		ads = answer;
		renderPage();
		await screen.findByText("ad-1");
		await waitFor(() => expect(adRequests).toBe(1));
		await waitFor(() => expect(queryClient.isFetching()).toBe(0));
		expect(cellsOf(0)).toEqual(["ad-1", "house-1", "ad-2"]);
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("another account never sees the names of the one before", async () => {
		renderPage();
		await screen.findByText("Winter sale");
		ads = () => new Promise<Response>(() => {});
		act(() => useAuth.setState({ userId: "u2" }));
		expect(screen.queryByText("Winter sale")).toBeNull();
		expect(cellsOf(0)).toEqual(["ad-1", "house-1", "ad-2"]);
		act(() => forgetUserQueries());
		act(() => useAuth.setState({ userId: "u1" }));
		expect(screen.queryByText("Winter sale")).toBeNull();
	});
});
