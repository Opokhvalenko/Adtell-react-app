import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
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
import { PAGER_TEXT } from "./components/TablePager";
import StatsPage from "./StatsPage";
import type { StatRow } from "./types";

const mockFetch = vi.fn<typeof fetch>();
const DAYS = ["2026-12-06", "2026-12-07", "2026-12-08"];

/** `perDay` rows for each day, oldest first as the API sends them: row-1, row-2 … */
function rowsByDay(perDay: number): StatRow[] {
	return DAYS.flatMap((day, d) =>
		Array.from({ length: perDay }, (_, i) => ({
			day,
			event: i % 2 === 0 ? "bidWon" : "noBid",
			adapter: `row-${d * perDay + i + 1}`,
			count: 1,
			wins: 0,
			cpmAvg: null,
		})),
	);
}

const shownRows = () =>
	screen.getAllByText(/^row-\d+$/).map((cell) => cell.textContent);
const names = (...numbers: number[]) => numbers.map((n) => `row-${n}`);

async function openPage(rows: StatRow[], range: string): Promise<void> {
	mockFetch.mockImplementation(async (input) => {
		const url = String(input);
		const isDays = isDayRequest(new URL(url, "http://x"));
		return Response.json(isDays ? [] : statsAnswerFor(url, rows));
	});
	render(
		<QueryClientProvider client={new QueryClient()}>
			<MemoryRouter>
				<StatsPage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
	await screen.findByText(range);
}

describe("StatsPage order of rows", () => {
	beforeEach(() => {
		useAuth.setState({ userId: null });
		mockFetch.mockReset();
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => vi.unstubAllGlobals());

	it("starts with the newest day, and the next page goes on without a gap or a repeat", async () => {
		await openPage(rowsByDay(20), "1–25 of 60");
		const seen = shownRows();
		expect(seen.slice(0, 2)).toEqual(names(41, 42));
		fireEvent.click(screen.getByRole("button", { name: PAGER_TEXT.next }));
		await screen.findByText("26–50 of 60");
		seen.push(...shownRows());
		fireEvent.click(screen.getByRole("button", { name: PAGER_TEXT.next }));
		await screen.findByText("51–60 of 60");
		seen.push(...shownRows());
		const range = (from: number) =>
			names(...Array.from({ length: 20 }, (_, i) => from + i));
		expect(seen).toEqual([...range(41), ...range(21), ...range(1)]);
	});

	it("a chosen sort wins, equal values stand newest first; without it the newest day is first again", async () => {
		await openPage(rowsByDay(2), "1–6 of 6");
		const newest = names(5, 6, 3, 4, 1, 2);
		expect(shownRows()).toEqual(newest);
		const byEvent = () =>
			fireEvent.click(
				within(screen.getByRole("columnheader", { name: "Event" })).getByRole(
					"button",
				),
			);
		byEvent();
		expect(shownRows()).toEqual(names(5, 3, 1, 6, 4, 2));
		byEvent();
		byEvent();
		expect(shownRows()).toEqual(newest);
	});

	it.each([
		[1000, "1–25 of 1,000", "row-1000"],
		[1001, "1–25 of 1,001", "row-1"],
	])(
		"%i rows: turned over only while all of them are loaded",
		async (count, range, first) => {
			// Row 1,000 has the newest day too: it is in the first block, so turning that over would show
			const rows = Array.from({ length: count }, (_, i) => ({
				day: i === count - 1 || i === 999 ? DAYS[2] : DAYS[0],
				event: "noBid",
				adapter: `row-${i + 1}`,
				count: 1,
				wins: 0,
				cpmAvg: null,
			}));
			await openPage(rows, range);
			expect(shownRows()[0]).toBe(first);
		},
	);

	it("Copy keeps the order of the API, not the newest first of the table", async () => {
		const writeText = vi.fn((_text: string) => Promise.resolve());
		vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
		await openPage(rowsByDay(1), "1–3 of 3");
		expect(shownRows()).toEqual(names(3, 2, 1));
		fireEvent.click(
			screen.getByRole("button", { name: "Copy CSV to clipboard" }),
		);
		await waitFor(() => expect(writeText).toHaveBeenCalled());
		expect(writeText.mock.calls[0][0].match(/row-\d+/g)).toEqual(
			names(1, 2, 3),
		);
	});
});
