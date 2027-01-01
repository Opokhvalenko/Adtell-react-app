import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANALYTICS_SAVED_VIEWS } from "@/config/analytics";
import { useAuth } from "@/store/auth";
import { isDayRequest, statsAnswerFor } from "@/test/statsAnswer";
import { COLUMNS_TEXT, GROUP_TEXT } from "./components/Controls";
import { RETENTION_TEXT } from "./components/DatesChoice";
import { FILTER_TEXT } from "./components/filterText";
import { TILE_TEXT } from "./components/tileText";
import StatsPage from "./StatsPage";
import { CPM_FIELD_LABELS, CPM_FILTER_TEXT } from "./utils/cpmFilter";
import { addDays, utcToday } from "./utils/dates";

const SAVED = {
	id: "view-1",
	name: "Wins by hour",
	groupBy: ["hour"],
	metrics: ["wins"],
	createdAt: "2026-12-13T10:00:00.000Z",
	updatedAt: "2026-12-13T10:00:00.000Z",
};
const mockFetch = vi.fn<typeof fetch>();
const SETTLE_MS = 600;
const settle = () => act(() => new Promise((r) => setTimeout(r, SETTLE_MS)));

const requests = () =>
	mockFetch.mock.calls.map(([input]) => new URL(String(input), "http://x"));
const rowRequests = () =>
	requests().filter((url) => url.searchParams.has("pageSize"));

type Router = ReturnType<typeof createMemoryRouter>;
const paramsOf = (router: Router) =>
	Object.fromEntries(new URLSearchParams(router.state.location.search));

async function openPage(search = ""): Promise<Router> {
	const router = createMemoryRouter(
		[{ path: "/stats", element: <StatsPage /> }],
		{
			initialEntries: [`/stats${search}`],
		},
	);
	render(
		<QueryClientProvider client={new QueryClient()}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
	await waitFor(() => expect(rowRequests()).toHaveLength(1));
	return router;
}
const goBack = (router: Router) => act(() => router.navigate(-1));

const list = (name: string) => screen.getByRole("combobox", { name });
const field = (name: string) => screen.getByRole("textbox", { name });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const choose = (name: string, value: string) =>
	fireEvent.change(list(name), { target: { value } });
function typeAndLeave(name: string, value: string): void {
	fireEvent.change(field(name), { target: { value } });
	fireEvent.blur(field(name));
}
/** A Group by or a Columns button; the table header has sort buttons of the same names. */
const toggle = (group: string, name: string | RegExp) =>
	within(screen.getByRole("group", { name: group })).getByRole("button", {
		name,
	});
/** The last one: another stands above the cards while a filter is applied. */
const resetUnderFields = () =>
	screen.getAllByRole("button", { name: FILTER_TEXT.reset }).at(-1) ??
	document.body;
const isGroupedBy = (name: string) =>
	toggle(GROUP_TEXT.legend, name).getAttribute("aria-pressed") === "true";
const column = (name: RegExp) => toggle(COLUMNS_TEXT.legend, name);

describe("StatsPage view in the address", () => {
	beforeEach(() => {
		useAuth.setState({ userId: null });
		mockFetch.mockReset();
		mockFetch.mockImplementation(async (input) => {
			const url = String(input);
			if (url.startsWith(ANALYTICS_SAVED_VIEWS))
				return Response.json({ items: [SAVED] });
			const isDays = isDayRequest(new URL(url, "http://x"));
			return Response.json(isDays ? [] : statsAnswerFor(url, []));
		});
		vi.stubGlobal("fetch", mockFetch);
	});
	afterEach(() => vi.unstubAllGlobals());

	it("opens the view of a link: fields, grouping, columns and the request", async () => {
		await openPage(
			"?from=2026-12-10&to=2026-12-11&groupBy=creativeId&metrics=wins&adapter=adtell&creativeId=x1&cpmMin=1.5",
		);
		expect(list(FILTER_TEXT.adapter)).toHaveValue("adtell");
		expect(field(FILTER_TEXT.creativeId)).toHaveValue("x1");
		expect(field(CPM_FIELD_LABELS.from)).toHaveValue("1.5");
		expect(isGroupedBy("Creative ID")).toBe(true);
		expect(isGroupedBy("Day")).toBe(false);
		expect(column(/^Events/)).toHaveAttribute("aria-pressed", "false");
		expect(column(/^Wins/)).toHaveAttribute("aria-pressed", "true");
		expect(Object.fromEntries(rowRequests()[0].searchParams)).toMatchObject({
			from: "2026-12-10",
			to: "2026-12-11",
			groupBy: "creativeId",
			adapter: "adtell",
			creativeId: "x1",
			cpmMin: "1.5",
		});
	});

	it("each choice is one entry; Back takes one away and the fields follow", async () => {
		const router = await openPage();
		choose(FILTER_TEXT.adapter, "adtell");
		typeAndLeave(CPM_FIELD_LABELS.from, "2");
		fireEvent.click(toggle(GROUP_TEXT.legend, "Creative ID"));
		fireEvent.click(column(/^Events/));
		expect(paramsOf(router)).toEqual({
			from: addDays(utcToday(), -2),
			to: utcToday(),
			groupBy: "day,event,adapter,creativeId",
			metrics: "bids,wins,cpmAvg",
			adapter: "adtell",
			cpmMin: "2",
		});

		await goBack(router);
		expect(column(/^Events/)).toHaveAttribute("aria-pressed", "true");
		await goBack(router);
		expect(isGroupedBy("Creative ID")).toBe(false);
		await goBack(router);
		expect(field(CPM_FIELD_LABELS.from)).toHaveValue("");
		expect(list(FILTER_TEXT.adapter)).toHaveValue("adtell");
		await goBack(router);
		expect(list(FILTER_TEXT.adapter)).toHaveValue("");
		expect(router.state.location.search).toBe("");
	});

	it("an unchanged value adds no entry: leaving a field, «2.0» for 2", async () => {
		const router = await openPage();
		const { key: start } = router.state.location;
		for (const name of [
			FILTER_TEXT.creativeId,
			...Object.values(CPM_FIELD_LABELS),
		])
			fireEvent.blur(field(name));
		expect(router.state.location.key).toBe(start);

		typeAndLeave(CPM_FIELD_LABELS.from, "2");
		const { key: applied } = router.state.location;
		expect(applied).not.toBe(start);
		fireEvent.blur(field(CPM_FIELD_LABELS.from));
		typeAndLeave(CPM_FIELD_LABELS.from, "2.0");
		expect(router.state.location.key).toBe(applied);
		expect(field(CPM_FIELD_LABELS.from)).toHaveValue("2.0");
	});

	it("a saved view is one entry: its columns and grouping together", async () => {
		useAuth.setState({ userId: "u1" });
		const router = await openPage();
		const views = await screen.findByRole("combobox", { name: /view/i });
		await within(views).findByRole("option", { name: SAVED.name });
		fireEvent.change(views, { target: { value: SAVED.id } });
		expect(paramsOf(router)).toMatchObject({
			groupBy: "hour",
			metrics: "wins",
		});
		await goBack(router);
		expect(router.state.location.search).toBe("");
	});

	it("«Reset filters» is one entry and one request; dates and grouping stay", async () => {
		const router = await openPage(
			"?from=2026-12-10&to=2026-12-11&groupBy=hour&event=bidWon&adapter=adtell&creativeId=x1&cpmMin=1&cpmMax=2",
		);
		typeAndLeave(CPM_FIELD_LABELS.to, "0");
		fireEvent.click(resetUnderFields());
		expect(paramsOf(router)).toEqual({
			from: "2026-12-10",
			to: "2026-12-11",
			groupBy: "hour",
		});
		expect(field(CPM_FIELD_LABELS.to)).toHaveValue("");
		expect(screen.queryByText(CPM_FILTER_TEXT.fromAboveTo)).toBeNull();
		expect(list(FILTER_TEXT.event)).toHaveFocus();
		await settle();
		// Both are gone: this one and the one above the cards
		expect(
			screen.queryByRole("button", { name: FILTER_TEXT.reset }),
		).toBeNull();
		expect(rowRequests()).toHaveLength(2);
		await goBack(router);
		expect(field(FILTER_TEXT.creativeId)).toHaveValue("x1");
		expect(field(CPM_FIELD_LABELS.to)).toHaveValue("2");
	});

	it("«Reset filters» over typed text alone clears it without an entry or a request", async () => {
		const router = await openPage();
		const { key } = router.state.location;
		const id = field(FILTER_TEXT.creativeId);
		id.focus();
		fireEvent.change(id, { target: { value: "ab" } });
		// The focus is still in the field: it leaves it during the reset
		fireEvent.click(button(FILTER_TEXT.reset));
		expect(id).toHaveValue("");
		expect(list(FILTER_TEXT.event)).toHaveFocus();
		expect(router.state.location.key).toBe(key);
		await settle();
		expect(rowRequests()).toHaveLength(1);
	});

	it.each([
		[FILTER_TEXT.creativeId, "x1"],
		[CPM_FIELD_LABELS.from, "2.0"],
	])(
		"%s: Enter applies the text and takes «Press Enter» away",
		async (name, text) => {
			await openPage();
			fireEvent.change(field(name), { target: { value: text } });
			// Only the messages are live, not the usual words
			expect(screen.getByText(FILTER_TEXT.pressEnter)).toHaveAttribute(
				"aria-live",
				"polite",
			);
			fireEvent.keyDown(field(name), { key: "Enter" });
			expect(screen.queryByText(FILTER_TEXT.pressEnter)).toBeNull();
			expect(screen.getByText(CPM_FILTER_TEXT.hint)).not.toHaveAttribute(
				"aria-live",
			);
		},
	);

	it("«Reset filters» stays while it has the focus, also when the window loses it", async () => {
		const router = await openPage("?cpmMax=3");
		const to = field(CPM_FIELD_LABELS.to);
		const reset = resetUnderFields();
		act(() => to.focus());
		fireEvent.change(to, { target: { value: "" } });
		act(() => reset.focus());
		expect(router.state.location.search).toBe("");
		expect(reset).toBeInTheDocument();
		// Another window: a blur, but the button is still the active element
		fireEvent.blur(reset);
		expect(reset).toHaveFocus();
		act(() => list(FILTER_TEXT.event).focus());
		expect(reset).not.toBeInTheDocument();
	});

	it("Back that takes the last filter away leaves the focus on «Reset filters»", async () => {
		const router = await openPage();
		choose(FILTER_TEXT.adapter, "adtell");
		const reset = resetUnderFields();
		act(() => reset.focus());
		await goBack(router);
		expect(router.state.location.search).toBe("");
		expect(reset).toHaveFocus();
		act(() => list(FILTER_TEXT.event).focus());
		expect(reset).not.toBeInTheDocument();
	});

	it("plain /stats opened again after UTC midnight shows the new days", async () => {
		vi.useFakeTimers({
			toFake: ["Date"],
			now: new Date("2026-12-31T23:59:00Z"),
		});
		try {
			const router = await openPage();
			vi.setSystemTime(new Date("2027-01-01T00:01:00Z"));
			await act(() => router.navigate("/stats"));
			await waitFor(() => expect(rowRequests()).toHaveLength(2));
			const asked = rowRequests().at(-1)?.searchParams;
			expect(asked?.get("from")).toBe("2026-12-30");
			expect(asked?.get("to")).toBe("2027-01-01");
		} finally {
			vi.useRealTimers();
		}
	});

	it("deleted days with a filter are called deleted, not filtered out", async () => {
		await openPage("?from=2020-01-01&to=2020-01-02&event=bidWon");
		// The table and the chart
		await waitFor(() =>
			expect(screen.getAllByText(RETENTION_TEXT.deleted)).toHaveLength(2),
		);
		expect(screen.getAllByText(TILE_TEXT.deleted)).toHaveLength(5);
		expect(screen.queryByText(FILTER_TEXT.noMatch)).toBeNull();
		// Above the cards and under the fields; none in the table
		expect(
			screen.getAllByRole("button", { name: FILTER_TEXT.reset }),
		).toHaveLength(2);
	});

	it("choosing the start view again leaves nothing after the address", async () => {
		const router = await openPage();
		choose(FILTER_TEXT.adapter, "adtell");
		choose(FILTER_TEXT.adapter, "");
		expect(router.state.location.search).toBe("");
	});

	it("a quick range is one entry with both dates and one request for the table", async () => {
		const router = await openPage();
		const yesterday = addDays(utcToday(), -1);
		fireEvent.click(button(/Dates \(UTC\)/));
		fireEvent.click(button("Yesterday"));
		choose(FILTER_TEXT.event, "bidWon");
		expect(paramsOf(router)).toMatchObject({ from: yesterday, to: yesterday });
		await settle();
		expect(rowRequests()).toHaveLength(2);
		const asked = rowRequests()[1].searchParams;
		expect(asked.get("from")).toBe(yesterday);
		expect(asked.get("event")).toBe("bidWon");

		await goBack(router);
		await goBack(router);
		expect(router.state.location.search).toBe("");
	});

	it("an applied field shows what a reload would show", async () => {
		const router = await openPage();
		typeAndLeave(FILTER_TEXT.creativeId, " ab ");
		typeAndLeave(CPM_FIELD_LABELS.to, "2,50");
		expect(paramsOf(router)).toMatchObject({ creativeId: "ab", cpmMax: "2.5" });
		expect(field(FILTER_TEXT.creativeId)).toHaveValue("ab");
		expect(field(CPM_FIELD_LABELS.to)).toHaveValue("2.5");
	});

	it("a wrong price goes from the field when Back changes the price filter", async () => {
		const router = await openPage();
		typeAndLeave(CPM_FIELD_LABELS.from, "3");
		typeAndLeave(CPM_FIELD_LABELS.to, "2");
		expect(screen.getByText(CPM_FILTER_TEXT.fromAboveTo)).toBeVisible();
		await goBack(router);
		expect(field(CPM_FIELD_LABELS.to)).toHaveValue("");
		expect(screen.queryByText(CPM_FILTER_TEXT.fromAboveTo)).toBeNull();
	});

	it("text not applied yet stays when another filter changes", async () => {
		await openPage();
		fireEvent.change(field(FILTER_TEXT.creativeId), {
			target: { value: "ab" },
		});
		choose(FILTER_TEXT.event, "bidWon");
		typeAndLeave(CPM_FIELD_LABELS.from, "1");
		expect(field(FILTER_TEXT.creativeId)).toHaveValue("ab");
	});
});
