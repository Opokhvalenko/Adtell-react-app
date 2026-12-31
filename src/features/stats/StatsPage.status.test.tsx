import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import { useAuth } from "@/store/auth";
import { isDayRequest, statsAnswerFor } from "@/test/statsAnswer";
import { GROUP_TEXT } from "./components/Controls";
import { TILE_TEXT } from "./components/MetricTiles";
import { PAGER_TEXT } from "./components/TablePager";
import { TABLE_TEXT } from "./components/tableText";
import StatsPage from "./StatsPage";
import type { StatRow } from "./types";

const HTTP_BAD_REQUEST = 400;
const AFTER_DEBOUNCE = { timeout: 3000 };
const mockFetch = vi.fn<typeof fetch>();

const rows = (count: number): StatRow[] =>
	Array.from({ length: count }, (_, i) => ({
		day: "2026-12-08",
		event: "bidWon",
		adapter: `row-${i + 1}`,
		count: 1,
		wins: 1,
		cpmAvg: 2.6,
	}));

/** The rows every table request gets, unless a test answers one itself. */
let answer: StatRow[];

function rowsResponse(input: RequestInfo | URL, shown = answer): Response {
	return Response.json(statsAnswerFor(String(input), shown));
}

/** Holds the next table request until the test sends its answer. */
function holdNext() {
	let send: (response: Response) => void = () => {};
	let asked: RequestInfo | URL = "";
	const held = new Promise<Response>((resolve) => {
		send = resolve;
	});
	nextAnswer = (input) => {
		asked = input;
		return held;
	};
	return {
		isAsked: () => waitFor(() => expect(asked).not.toBe(""), AFTER_DEBOUNCE),
		send: (response?: Response) =>
			act(async () => send(response ?? rowsResponse(asked))),
	};
}
let nextAnswer: ((input: RequestInfo | URL) => Promise<Response>) | null;

/** Every text the line had, in order: a screen reader reads each change out. */
let said: string[];
let observer: MutationObserver;
/** The other status lines of the page are visible. */
function line(): HTMLElement {
	const [found] = screen
		.getAllByRole("status")
		.filter((el) => el.classList.contains("sr-only"));
	return found;
}

async function openPage(client = new QueryClient()): Promise<void> {
	render(
		<QueryClientProvider client={client}>
			<MemoryRouter initialEntries={["/stats"]}>
				<StatsPage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
	said = [];
	observer = new MutationObserver(() => {
		const text = line().textContent ?? "";
		if (text !== (said.at(-1) ?? "")) said.push(text);
	});
	observer.observe(line(), {
		subtree: true,
		childList: true,
		characterData: true,
	});
}
async function openWithRows(): Promise<void> {
	await openPage();
	await screen.findByText("row-1");
}

const chooseAdapter = (value: string) =>
	fireEvent.change(screen.getByRole("combobox", { name: "Adapter" }), {
		target: { value },
	});
const pressGroup = (name: string) =>
	fireEvent.click(
		within(screen.getByRole("group", { name: GROUP_TEXT.legend })).getByRole(
			"button",
			{ name },
		),
	);
const pager = (name: string) => screen.getByRole("button", { name });
const saysAfterChoice = (text: string) =>
	waitFor(() => expect(line()).toHaveTextContent(text), AFTER_DEBOUNCE);

beforeEach(() => {
	useAuth.setState({ userId: null });
	answer = rows(30);
	nextAnswer = null;
	mockFetch.mockReset();
	mockFetch.mockImplementation(async (input) => {
		if (isDayRequest(new URL(String(input), "http://x")))
			return Response.json([]);
		const custom = nextAnswer;
		nextAnswer = null;
		return custom ? custom(input) : rowsResponse(input);
	});
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => {
	observer.disconnect();
	vi.unstubAllGlobals();
});

describe("Stats: new results are announced", () => {
	it("is a polite line, empty on the first load", async () => {
		await openWithRows();
		expect(line()).toHaveAttribute("role", "status");
		expect(said).toEqual([]);
	});

	it.each([
		[30, "Statistics updated: 30 rows."],
		[1, "Statistics updated: 1 row."],
		[0, "Statistics updated: no rows."],
		[1200, "Statistics updated: 1,200 rows."],
	])("a new filter with %i rows: one message", async (count, text) => {
		await openWithRows();
		answer = rows(count);
		chooseAdapter("adtell");
		await saysAfterChoice(text);
		expect(said).toEqual([text]);
	});

	it("says nothing while the rows load, and the same number of rows twice", async () => {
		await openWithRows();
		chooseAdapter("adtell");
		await saysAfterChoice("30 rows");
		const next = holdNext();
		chooseAdapter("prebid");
		expect(line()).toHaveTextContent("");
		await next.isAsked();
		expect(line()).toHaveTextContent("");
		await next.send();
		await saysAfterChoice("30 rows");
		expect(said).toEqual([
			"Statistics updated: 30 rows.",
			"",
			"Statistics updated: 30 rows.",
		]);
	});

	it("a new grouping keeps the same line, though the table is a new one", async () => {
		await openWithRows();
		const before = line();
		pressGroup("Hour");
		await saysAfterChoice("30 rows");
		expect(line()).toBe(before);
		expect(said).toEqual(["Statistics updated: 30 rows."]);
	});

	it("rows that are still remembered are announced too", async () => {
		await openWithRows();
		chooseAdapter("adtell");
		await saysAfterChoice("30 rows");
		chooseAdapter("");
		expect(line()).toHaveTextContent("");
		await saysAfterChoice("30 rows");
	});

	it("remembered rows that are out of date: only the new number is said", async () => {
		const client = new QueryClient();
		await openPage(client);
		await screen.findByText("row-1");
		chooseAdapter("adtell");
		await saysAfterChoice("30 rows");
		await client.invalidateQueries({ refetchType: "none" });
		answer = rows(35);
		const newer = holdNext();
		chooseAdapter("");
		await newer.isAsked();
		expect(line()).toHaveTextContent("");
		await newer.send();
		await saysAfterChoice("35 rows");
		expect(said).toEqual([
			"Statistics updated: 30 rows.",
			"",
			"Statistics updated: 35 rows.",
		]);
	});

	it("a page of the next thousand says only its rows, when they are there", async () => {
		answer = rows(1001);
		await openWithRows();
		fireEvent.change(screen.getByRole("combobox", { name: PAGER_TEXT.rows }), {
			target: { value: "500" },
		});
		fireEvent.click(pager(PAGER_TEXT.next));
		await saysAfterChoice("Rows 501–1,000 of 1,001.");
		const next = holdNext();
		fireEvent.click(pager(PAGER_TEXT.next));
		await next.isAsked();
		expect(line()).toHaveTextContent("");
		await next.send();
		await saysAfterChoice("Rows 1,001–1,001 of 1,001.");
		expect(said.filter((text) => text.startsWith("Statistics"))).toEqual([]);
	});

	it("a choice made during the first load is announced", async () => {
		const first = holdNext();
		await openPage();
		await first.isAsked();
		chooseAdapter("adtell");
		await saysAfterChoice("30 rows");
	});

	it("a page turn says only the rows, a metric says nothing", async () => {
		await openWithRows();
		fireEvent.click(pager(PAGER_TEXT.next));
		await saysAfterChoice("Rows 26–30 of 30.");
		fireEvent.click(pager(PAGER_TEXT.previous));
		await saysAfterChoice("Rows 1–25 of 30.");
		fireEvent.click(
			within(screen.getByRole("group", { name: TILE_TEXT.group })).getByRole(
				"button",
				{ name: /^Events/ },
			),
		);
		await act(async () => {});
		expect(said).toEqual(["Rows 26–30 of 30.", "Rows 1–25 of 30."]);
	});

	it("a new filter on page 2 says one message, not the rows of page 1 as well", async () => {
		await openWithRows();
		fireEvent.click(pager(PAGER_TEXT.next));
		await saysAfterChoice("Rows 26–30 of 30.");
		chooseAdapter("adtell");
		await saysAfterChoice("Statistics updated");
		expect(said).toEqual([
			"Rows 26–30 of 30.",
			"",
			"Statistics updated: 30 rows.",
		]);
	});

	it("an error is left to its own alert; the rows after «Try again» are announced", async () => {
		await openWithRows();
		nextAnswer = async () => Response.json({}, { status: HTTP_BAD_REQUEST });
		chooseAdapter("adtell");
		const alert = await screen.findByRole("alert", {}, AFTER_DEBOUNCE);
		expect(said).toEqual([]);
		fireEvent.click(
			within(alert).getByRole("button", { name: TABLE_TEXT.retry }),
		);
		await saysAfterChoice("30 rows");
	});

	it("a first load that failed: the rows after «Try again» are announced", async () => {
		nextAnswer = async () => Response.json({}, { status: HTTP_BAD_REQUEST });
		await openPage();
		const alert = await screen.findByRole("alert");
		fireEvent.click(
			within(alert).getByRole("button", { name: TABLE_TEXT.retry }),
		);
		await saysAfterChoice("Statistics updated: 30 rows.");
	});
});

describe("Stats: the focus stays on the pager", () => {
	it("Next on the last page and Previous on the first keep it and do nothing more", async () => {
		await openWithRows();
		const next = pager(PAGER_TEXT.next);
		next.focus();
		fireEvent.click(next);
		await screen.findByText("26–30 of 30", { exact: true });
		expect(next).toHaveFocus();
		expect(next).toHaveAttribute("aria-disabled", "true");
		expect(next).not.toBeDisabled();
		fireEvent.click(next);
		expect(screen.getByText("26–30 of 30", { exact: true })).toBeVisible();

		const previous = pager(PAGER_TEXT.previous);
		expect(previous).not.toHaveAttribute("aria-disabled");
		previous.focus();
		fireEvent.click(previous);
		await screen.findByText("1–25 of 30", { exact: true });
		expect(previous).toHaveFocus();
		expect(previous).toHaveAttribute("aria-disabled", "true");
		expect(previous).not.toBeDisabled();
		fireEvent.click(previous);
		expect(screen.getByText("1–25 of 30", { exact: true })).toBeVisible();
	});
});
