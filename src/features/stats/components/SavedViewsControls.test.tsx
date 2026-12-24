import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NAV_TEXT } from "@/components/nav/navText";
import { ANALYTICS_SAVED_VIEWS } from "@/config/analytics";
import { queryClient } from "@/lib/query";
import { useAuth } from "@/store/auth";
import { createFakeServer, jsonResponse } from "@/test/fakeServer";
import type { SavedView } from "../savedViewsApi";
import { SAVED_VIEWS_ERROR_TEXT, SAVED_VIEWS_TEXT } from "../savedViewsText";
import type { MetricKey } from "../types";
import { savedViewsKey } from "../useSavedViews";
import { groupByParam } from "../utils/groupBy";
import { VIEW_NAME_TEXT } from "../utils/viewName";
import { SavedViewsControls } from "./SavedViewsControls";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_CONFLICT = 409;

const USER_A = "user-a";
const USER_B = "user-b";
const LIST = ANALYTICS_SAVED_VIEWS;
const itemUrl = (id: string) => `${LIST}/${encodeURIComponent(id)}`;

const DAILY: SavedView = {
	id: "v1",
	name: "Daily wins",
	groupBy: ["day"],
	metrics: ["wins"],
};
const BY_ADAPTER: SavedView = {
	id: "v2",
	name: "Wins by adapter",
	groupBy: ["event", "adapter"],
	metrics: ["count", "cpmAvg"],
};
/** Same keys as DAILY, another name. */
const DAILY_TWIN: SavedView = { ...DAILY, id: "v3", name: "Twin" };

/** Page defaults in this harness: DAILY's keys. */
const START = { groupBy: "day", metrics: ["wins"] satisfies MetricKey[] };

const server = createFakeServer();
const { sent, answer, expectSentOnce } = server;
const json = jsonResponse;

/** The block with the page's filters: loading a view sets them, two buttons change them. */
function Harness() {
	const [groupBy, setGroupBy] = useState(START.groupBy);
	const [metrics, setMetrics] = useState<MetricKey[]>(START.metrics);
	return (
		<>
			<button type="button" onClick={() => setMetrics(["count"])}>
				other metrics
			</button>
			<button type="button" onClick={() => setMetrics(["wins"])}>
				wins only
			</button>
			<SavedViewsControls
				groupBy={groupBy}
				metrics={metrics}
				onLoad={(v) => {
					setMetrics(v.metrics);
					setGroupBy(groupByParam(v.groupBy));
				}}
			/>
		</>
	);
}

function renderBlock() {
	return render(
		<QueryClientProvider client={queryClient}>
			<Harness />
		</QueryClientProvider>,
	);
}

async function renderLoaded(views: SavedView[]) {
	renderBlock();
	await answer("GET", LIST, json(HTTP_OK, { items: views }));
	await waitFor(() => expect(select()).toBeEnabled());
}

const select = () =>
	screen.getByRole("combobox", { name: SAVED_VIEWS_TEXT.label });
const nameField = () =>
	screen.getByRole("textbox", { name: SAVED_VIEWS_TEXT.nameLabel });
const saveButton = () =>
	screen.getByRole("button", { name: SAVED_VIEWS_TEXT.save });
const deleteButton = () => screen.getByRole("button", { name: /^Delete view/ });
const line = () => screen.getByRole("status");

function load(view: SavedView) {
	fireEvent.change(select(), { target: { value: view.id } });
}
function typeName(text: string) {
	fireEvent.change(nameField(), { target: { value: text } });
}

beforeEach(() => {
	server.reset();
	vi.stubGlobal("fetch", server.fetch);
	queryClient.clear();
	useAuth.setState({ isLoggedIn: true, isLoading: false, userId: USER_A });
});
afterEach(() => vi.unstubAllGlobals());

describe("SavedViewsControls: list states", () => {
	it("loading: select off, Save says why and sends nothing", () => {
		renderBlock();
		expect(select()).toBeDisabled();
		expect(
			within(select()).getByRole("option", { name: SAVED_VIEWS_TEXT.loading }),
		).toBeInTheDocument();
		expect(saveButton()).toHaveAttribute("aria-disabled", "true");
		expect(saveButton()).toHaveAccessibleDescription(
			SAVED_VIEWS_TEXT.stillLoading,
		);
		fireEvent.click(saveButton());
		expect(sent("POST", LIST)).toHaveLength(0);
	});

	it("failed load: «Try again» shows once, on the button", async () => {
		renderBlock();
		await answer("GET", LIST, json(HTTP_BAD_REQUEST, {}));
		const text = await screen.findByText(SAVED_VIEWS_ERROR_TEXT.loadFailed);
		expect(text.textContent).not.toContain(SAVED_VIEWS_TEXT.retry);
		expect(
			screen.getByRole("button", { name: SAVED_VIEWS_TEXT.retry }),
		).toBeVisible();
	});

	it("failed with no list: the load text, Try again asks once more", async () => {
		renderBlock();
		await answer("GET", LIST, json(HTTP_BAD_REQUEST, {}));
		expect(
			await screen.findByText(SAVED_VIEWS_ERROR_TEXT.loadFailed),
		).toBeVisible();
		expect(saveButton()).toHaveAccessibleDescription(
			SAVED_VIEWS_TEXT.unavailable,
		);
		const retry = screen.getByRole("button", { name: SAVED_VIEWS_TEXT.retry });
		fireEvent.click(retry);
		// No list yet: the query is loading again, so the select says so and Try again goes away
		await waitFor(() =>
			expect(
				within(select()).getByRole("option", {
					name: SAVED_VIEWS_TEXT.loading,
				}),
			).toBeInTheDocument(),
		);
		expect(retry).not.toBeInTheDocument();
		expect(sent("GET", LIST)).toHaveLength(2);
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY] }));
		await waitFor(() =>
			expect(screen.queryByText(SAVED_VIEWS_ERROR_TEXT.loadFailed)).toBeNull(),
		);
		expect(
			screen.queryByRole("button", { name: SAVED_VIEWS_TEXT.retry }),
		).toBeNull();
		expect(saveButton()).not.toHaveAttribute("aria-disabled");
	});

	it("a failed reload after a save: the list stays, both lines show", async () => {
		await renderLoaded([DAILY]);
		typeName("Mon");
		fireEvent.click(saveButton());
		await answer(
			"POST",
			LIST,
			json(HTTP_CREATED, { ...DAILY, id: "n1", name: "Mon" }),
		);
		await answer("GET", LIST, json(HTTP_BAD_REQUEST, {}));
		expect(
			await screen.findByText(SAVED_VIEWS_ERROR_TEXT.loadFailed),
		).toBeVisible();
		expect(line()).toHaveTextContent('View "Mon" saved.');
		expect(select()).toHaveValue("n1");
		// With a list on screen the error stays while Try again runs: busy, one request at a time
		const retry = screen.getByRole("button", { name: SAVED_VIEWS_TEXT.retry });
		fireEvent.click(retry);
		await waitFor(() => expect(retry).toHaveAttribute("aria-busy", "true"));
		expect(retry).toHaveAttribute("aria-disabled", "true");
		fireEvent.click(retry);
		await act(async () => {});
		expect(sent("GET", LIST)).toHaveLength(3);
		// Cleared while it runs, so the same text failing again is announced again
		expect(screen.queryByText(SAVED_VIEWS_ERROR_TEXT.loadFailed)).toBeNull();
		await answer("GET", LIST, json(HTTP_BAD_REQUEST, {}));
		expect(
			await screen.findByText(SAVED_VIEWS_ERROR_TEXT.loadFailed),
		).toBeVisible();
		await waitFor(() => expect(retry).not.toHaveAttribute("aria-busy"));
		expect(retry).not.toHaveAttribute("aria-disabled");
		expect(select()).toHaveValue("n1");
		fireEvent.click(retry);
		await waitFor(() => expect(sent("GET", LIST)).toHaveLength(4));
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY] }));
		await waitFor(() =>
			expect(screen.queryByText(SAVED_VIEWS_ERROR_TEXT.loadFailed)).toBeNull(),
		);
	});

	it("a background reload after a failure keeps the error text on screen", async () => {
		await renderLoaded([DAILY]);
		act(() => {
			void queryClient.invalidateQueries({ queryKey: savedViewsKey(USER_A) });
		});
		await answer("GET", LIST, json(HTTP_BAD_REQUEST, {}));
		expect(
			await screen.findByText(SAVED_VIEWS_ERROR_TEXT.loadFailed),
		).toBeVisible();
		// Another reload the user did not ask for (focus, another write): the text stays
		act(() => {
			void queryClient.invalidateQueries({ queryKey: savedViewsKey(USER_A) });
		});
		await waitFor(() => expect(sent("GET", LIST)).toHaveLength(3));
		expect(screen.getByText(SAVED_VIEWS_ERROR_TEXT.loadFailed)).toBeVisible();
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY] }));
		await waitFor(() =>
			expect(screen.queryByText(SAVED_VIEWS_ERROR_TEXT.loadFailed)).toBeNull(),
		);
	});

	it("two Try again presses while offline: the text stays hidden until the reload runs and fails", async () => {
		await renderLoaded([DAILY]);
		act(() => {
			void queryClient.invalidateQueries({ queryKey: savedViewsKey(USER_A) });
		});
		await answer("GET", LIST, json(HTTP_BAD_REQUEST, {}));
		const retry = await screen.findByRole("button", {
			name: SAVED_VIEWS_TEXT.retry,
		});
		act(() => onlineManager.setOnline(false));
		try {
			// Offline the reload waits paused, so a second press is not blocked and replaces it
			fireEvent.click(retry);
			fireEvent.click(retry);
			await act(async () => {});
			act(() => onlineManager.setOnline(true));
			await waitFor(() => expect(sent("GET", LIST)).toHaveLength(3));
			// The first press settled when the second replaced it: the text must stay hidden
			expect(screen.queryByText(SAVED_VIEWS_ERROR_TEXT.loadFailed)).toBeNull();
			await answer("GET", LIST, json(HTTP_BAD_REQUEST, {}));
			expect(
				await screen.findByText(SAVED_VIEWS_ERROR_TEXT.loadFailed),
			).toBeVisible();
		} finally {
			act(() => onlineManager.setOnline(true));
		}
	});

	it("empty: says there are no views yet", async () => {
		await renderLoaded([]);
		expect(
			within(select()).getByRole("option", { name: SAVED_VIEWS_TEXT.empty }),
		).toBeInTheDocument();
	});

	it("success: the names in the server order", async () => {
		await renderLoaded([BY_ADAPTER, DAILY]);
		const names = within(select())
			.getAllByRole("option")
			.map((o) => o.textContent);
		expect(names).toEqual([SAVED_VIEWS_TEXT.load, BY_ADAPTER.name, DAILY.name]);
		// The load-error line is there before any error, so a later failure is announced
		const errorLine = document.querySelector('[aria-live="polite"]');
		expect(errorLine).toBeInTheDocument();
		expect(errorLine).toBeEmptyDOMElement();
	});
});

describe("SavedViewsControls: load and the shown view", () => {
	it("load fills the name, shows the view; other filters drop it, the same filters bring it back", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(BY_ADAPTER);
		expect(nameField()).toHaveValue(BY_ADAPTER.name);
		expect(select()).toHaveValue(BY_ADAPTER.id);
		expect(deleteButton()).toHaveAccessibleName(
			SAVED_VIEWS_TEXT.deleteNamed(BY_ADAPTER.name),
		);

		fireEvent.click(screen.getByRole("button", { name: "other metrics" }));
		expect(select()).toHaveValue("");
		expect(deleteButton()).toHaveAttribute("aria-disabled", "true");
		expect(deleteButton()).toHaveAccessibleName(SAVED_VIEWS_TEXT.deleteView);
	});

	it("the Delete hint shows on focus and hover only, and describes only Delete", async () => {
		await renderLoaded([DAILY]);
		expect(screen.queryByText(SAVED_VIEWS_TEXT.deleteHint)).toBeNull();
		expect(deleteButton()).not.toHaveAttribute("aria-describedby");
		expect(saveButton()).not.toHaveAttribute("aria-describedby");
		fireEvent.focus(deleteButton());
		expect(deleteButton()).toHaveAccessibleDescription(
			SAVED_VIEWS_TEXT.deleteHint,
		);
		expect(saveButton()).not.toHaveAttribute("aria-describedby");
		fireEvent.blur(deleteButton());
		expect(screen.queryByText(SAVED_VIEWS_TEXT.deleteHint)).toBeNull();
		fireEvent.mouseEnter(deleteButton());
		expect(screen.getByText(SAVED_VIEWS_TEXT.deleteHint)).toBeVisible();
		fireEvent.mouseLeave(deleteButton());
		expect(screen.queryByText(SAVED_VIEWS_TEXT.deleteHint)).toBeNull();
	});

	it("while the list loads, Delete is not described by the Save reason", () => {
		renderBlock();
		expect(deleteButton()).not.toHaveAttribute("aria-describedby");
	});

	it("filters that equal a view without a load show nothing; a press on Delete says why", async () => {
		await renderLoaded([DAILY]);
		expect(select()).toHaveValue("");
		expect(deleteButton()).toHaveAttribute("aria-disabled", "true");
		fireEvent.click(deleteButton());
		expect(screen.getByText(SAVED_VIEWS_TEXT.deleteHint)).toBeVisible();
		expect(deleteButton()).toHaveAccessibleDescription(
			SAVED_VIEWS_TEXT.deleteHint,
		);
		expect(sent("DELETE", itemUrl(DAILY.id))).toHaveLength(0);
	});

	it("two views with the same keys: the loaded one is shown and deleted", async () => {
		await renderLoaded([DAILY, DAILY_TWIN]);
		load(DAILY_TWIN);
		expect(select()).toHaveValue(DAILY_TWIN.id);
		fireEvent.click(deleteButton());
		await expectSentOnce("DELETE", itemUrl(DAILY_TWIN.id));
		expect(sent("DELETE", itemUrl(DAILY.id))).toHaveLength(0);
	});

	it("a reload without the shown view clears it", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(DAILY);
		act(() => {
			void queryClient.invalidateQueries({ queryKey: savedViewsKey(USER_A) });
		});
		await answer("GET", LIST, json(HTTP_OK, { items: [BY_ADAPTER] }));
		await waitFor(() => expect(select()).toHaveValue(""));
		expect(deleteButton()).toHaveAttribute("aria-disabled", "true");
	});

	it("another account: the block starts over", async () => {
		await renderLoaded([DAILY]);
		load(DAILY);
		act(() => useAuth.setState({ userId: USER_B }));
		expect(nameField()).toHaveValue("");
		expect(select()).toBeDisabled();
	});
});

describe("SavedViewsControls: save", () => {
	it("a new name without the spaces around it: POST, then the new view is shown", async () => {
		await renderLoaded([BY_ADAPTER]);
		typeName("  Mon  ");
		fireEvent.click(saveButton());
		await waitFor(() =>
			expect(saveButton()).toHaveAttribute("aria-busy", "true"),
		);
		expect(deleteButton()).toHaveAttribute("aria-disabled", "true");
		await answer(
			"POST",
			LIST,
			json(HTTP_CREATED, { ...DAILY, id: "n1", name: "Mon" }),
		);
		expect(sent("POST", LIST)[0].body).toEqual({
			name: "Mon",
			groupBy: ["day"],
			metrics: ["wins"],
		});
		await waitFor(() => expect(line()).toHaveTextContent('View "Mon" saved.'));
		expect(select()).toHaveValue("n1");
		expect(saveButton()).not.toHaveAttribute("aria-busy");
	});

	it.each(["", "   "])("the field %j saves «Default»", async (typed) => {
		await renderLoaded([]);
		typeName(typed);
		fireEvent.click(saveButton());
		await waitFor(() => expect(sent("POST", LIST)).toHaveLength(1));
		expect(sent("POST", LIST)[0].body).toMatchObject({
			name: VIEW_NAME_TEXT.defaultName,
		});
	});

	it("a name of invisible characters: marked, focused, nothing sent", async () => {
		await renderLoaded([]);
		typeName("\u200b");
		saveButton().focus();
		fireEvent.click(saveButton());
		expect(nameField()).toHaveAttribute("aria-invalid", "true");
		expect(nameField()).toHaveAccessibleDescription(VIEW_NAME_TEXT.invisible);
		expect(nameField()).toHaveFocus();
		expect(sent("POST", LIST)).toHaveLength(0);
		typeName("ok");
		expect(nameField()).not.toHaveAttribute("aria-invalid");
	});

	it("another view's name while one is shown: PUT over that one, which is then shown", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(BY_ADAPTER);
		fireEvent.click(screen.getByRole("button", { name: "wins only" }));
		typeName("daily WINS");
		fireEvent.click(saveButton());
		await answer(
			"PUT",
			itemUrl(DAILY.id),
			json(HTTP_OK, { ...DAILY, groupBy: ["event", "adapter"] }),
		);
		expect(sent("PUT", itemUrl(DAILY.id))[0].body).toEqual({
			name: "daily WINS",
			groupBy: ["event", "adapter"],
			metrics: ["wins"],
		});
		await waitFor(() =>
			expect(line()).toHaveTextContent('View "daily WINS" updated.'),
		);
		expect(select()).toHaveValue(DAILY.id);
		expect(deleteButton()).toHaveAccessibleName(
			SAVED_VIEWS_TEXT.deleteNamed(DAILY.name),
		);
	});

	it("a refused save: the text in the line; editing the name clears it", async () => {
		await renderLoaded([DAILY]);
		typeName("New");
		fireEvent.click(saveButton());
		await answer(
			"POST",
			LIST,
			json(HTTP_CONFLICT, { error: "Limit reached: 20" }),
		);
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY] }));
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_ERROR_TEXT.limit),
		);
		typeName("Newer");
		expect(line()).toHaveTextContent("");
	});
});

describe("SavedViewsControls: the name field after a refused name, a save and a delete", () => {
	const TOO_LONG = "W".repeat(61);
	/** 60 code points (120 UTF-16 units): the longest name that is accepted. */
	const LONGEST_EMOJI = "😀".repeat(60);
	const NEW_NAME = "Mon";

	it("a name over 60 characters: nothing sent, the field is marked and focused", async () => {
		await renderLoaded([DAILY]);
		typeName(TOO_LONG);
		saveButton().focus();
		fireEvent.click(saveButton());
		expect(nameField()).toHaveAttribute("aria-invalid", "true");
		expect(nameField()).toHaveAccessibleDescription(VIEW_NAME_TEXT.tooLong);
		expect(nameField()).toHaveFocus();
		expect(sent("POST", LIST)).toHaveLength(0);
	});

	it("60 characters with emoji are sent, and focus stays on Save", async () => {
		await renderLoaded([DAILY]);
		typeName(LONGEST_EMOJI);
		saveButton().focus();
		fireEvent.click(saveButton());
		await waitFor(() => expect(sent("POST", LIST)).toHaveLength(1));
		expect(nameField()).not.toHaveAttribute("aria-invalid");
		expect(saveButton()).toHaveFocus();
	});

	it("Save with a bad name while a delete runs: ignored, no mark, focus stays", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(DAILY);
		fireEvent.click(deleteButton());
		await waitFor(() =>
			expect(sent("DELETE", itemUrl(DAILY.id))).toHaveLength(1),
		);
		typeName(TOO_LONG);
		saveButton().focus();
		fireEvent.click(saveButton());
		expect(nameField()).not.toHaveAttribute("aria-invalid");
		expect(saveButton()).toHaveFocus();
		expect(sent("POST", LIST)).toHaveLength(0);
	});

	it("a new view: the field shows the name that was sent", async () => {
		await renderLoaded([DAILY]);
		typeName(`  ${NEW_NAME}  `);
		fireEvent.click(saveButton());
		await answer(
			"POST",
			LIST,
			json(HTTP_CREATED, { ...DAILY, id: "n1", name: NEW_NAME }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.saved(NEW_NAME)),
		);
		expect(nameField()).toHaveValue(NEW_NAME);
		expect(select()).toHaveValue("n1");
	});

	it("a decomposed name: the field shows the composed (NFC) name that was sent", async () => {
		await renderLoaded([DAILY]);
		// «e» + combining acute is sent as one «é»
		typeName("  daily wins e\u0301  ");
		fireEvent.click(saveButton());
		await waitFor(() => expect(sent("POST", LIST)).toHaveLength(1));
		await answer(
			"POST",
			LIST,
			json(HTTP_CREATED, { ...DAILY, id: "n2", name: "daily wins é" }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.saved("daily wins é")),
		);
		expect(nameField()).toHaveValue("daily wins é");
	});

	it("PUT over a view with the same key in another case: the field shows the sent name", async () => {
		await renderLoaded([DAILY]);
		typeName("  DAILY wins  ");
		fireEvent.click(saveButton());
		await answer(
			"PUT",
			itemUrl(DAILY.id),
			json(HTTP_OK, { ...DAILY, name: "DAILY wins" }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.updated("DAILY wins")),
		);
		expect(nameField()).toHaveValue("DAILY wins");
		expect(select()).toHaveValue(DAILY.id);
	});

	it("a blank field: «Default» is saved and shown in the field", async () => {
		await renderLoaded([]);
		typeName("   ");
		fireEvent.click(saveButton());
		await answer(
			"POST",
			LIST,
			json(HTTP_CREATED, {
				...DAILY,
				id: "n1",
				name: VIEW_NAME_TEXT.defaultName,
			}),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(
				SAVED_VIEWS_TEXT.saved(VIEW_NAME_TEXT.defaultName),
			),
		);
		expect(nameField()).toHaveValue(VIEW_NAME_TEXT.defaultName);
	});

	it("typing while the save runs: the field keeps the new text", async () => {
		await renderLoaded([DAILY]);
		typeName(`  ${NEW_NAME}  `);
		fireEvent.click(saveButton());
		await waitFor(() => expect(sent("POST", LIST)).toHaveLength(1));
		typeName("Tue");
		await answer(
			"POST",
			LIST,
			json(HTTP_CREATED, { ...DAILY, id: "n1", name: NEW_NAME }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.saved(NEW_NAME)),
		);
		expect(nameField()).toHaveValue("Tue");
	});

	it("a failed save keeps the field exactly as typed", async () => {
		await renderLoaded([DAILY]);
		typeName(`  ${NEW_NAME}  `);
		fireEvent.click(saveButton());
		await answer(
			"POST",
			LIST,
			json(HTTP_CONFLICT, { error: "Limit reached: 20" }),
		);
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY] }));
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_ERROR_TEXT.limit),
		);
		expect(nameField()).toHaveValue(`  ${NEW_NAME}  `);
	});

	it("an unreadable answer and no such view after the reload: the field keeps the typed text", async () => {
		await renderLoaded([DAILY]);
		typeName(`  ${NEW_NAME}  `);
		fireEvent.click(saveButton());
		await answer("POST", LIST, json(HTTP_CREATED, { nope: true }));
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY] }));
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.saved(NEW_NAME)),
		);
		expect(select()).toHaveValue("");
		expect(nameField()).toHaveValue(`  ${NEW_NAME}  `);
	});

	it("409 name taken: the field keeps the text; the second Save sends PUT and shows the sent name", async () => {
		await renderLoaded([DAILY]);
		typeName(`  ${NEW_NAME}  `);
		fireEvent.click(saveButton());
		await answer("POST", LIST, json(HTTP_CONFLICT, { error: "Name taken" }));
		const taken: SavedView = { ...BY_ADAPTER, id: "n7", name: NEW_NAME };
		await answer("GET", LIST, json(HTTP_OK, { items: [DAILY, taken] }));
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_ERROR_TEXT.nameTaken),
		);
		expect(nameField()).toHaveValue(`  ${NEW_NAME}  `);
		fireEvent.click(saveButton());
		await answer(
			"PUT",
			itemUrl(taken.id),
			json(HTTP_OK, { ...taken, groupBy: ["day"], metrics: ["wins"] }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.updated(NEW_NAME)),
		);
		expect(nameField()).toHaveValue(NEW_NAME);
	});

	it("Delete keeps a name the user typed, and the next Save sends it", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(DAILY);
		typeName(NEW_NAME);
		fireEvent.click(deleteButton());
		await answer(
			"DELETE",
			itemUrl(DAILY.id),
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.deleted(DAILY.name)),
		);
		expect(nameField()).toHaveValue(NEW_NAME);
		expect(nameField()).toHaveFocus();
		fireEvent.click(saveButton());
		await waitFor(() => expect(sent("POST", LIST)).toHaveLength(1));
		expect(sent("POST", LIST)[0].body).toMatchObject({ name: NEW_NAME });
	});

	it("Delete clears the field when it still holds the view's name by key", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(DAILY);
		typeName(`  ${DAILY.name.toUpperCase()}\u00a0 `);
		fireEvent.click(deleteButton());
		await answer(
			"DELETE",
			itemUrl(DAILY.id),
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.deleted(DAILY.name)),
		);
		expect(nameField()).toHaveValue("");
	});
});

describe("SavedViewsControls: a load while a save runs", () => {
	it("the loaded view stays shown with its name after the save answer", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		typeName("Mon");
		fireEvent.click(saveButton());
		await waitFor(() => expect(sent("POST", LIST)).toHaveLength(1));
		load(BY_ADAPTER);
		await answer(
			"POST",
			LIST,
			json(HTTP_CREATED, { ...DAILY, id: "n1", name: "Mon" }),
		);
		await waitFor(() => expect(line()).toHaveTextContent('View "Mon" saved.'));
		expect(select()).toHaveValue(BY_ADAPTER.id);
		expect(nameField()).toHaveValue(BY_ADAPTER.name);
	});
});

describe("SavedViewsControls: delete", () => {
	it("a tap on the blocked Delete, then a load: the hint does not come back once the filters change", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		// A tap sends neither blur nor mouseleave afterwards
		fireEvent.click(deleteButton());
		expect(screen.getByText(SAVED_VIEWS_TEXT.deleteHint)).toBeInTheDocument();
		load(DAILY);
		fireEvent.click(screen.getByRole("button", { name: "other metrics" }));
		expect(select()).toHaveValue("");
		expect(screen.queryByText(SAVED_VIEWS_TEXT.deleteHint)).toBeNull();
	});

	it("a pointer still over Delete after it deleted the view does not bring the hint", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(DAILY);
		// A click with no focus on the button (Safari): no blur clears the hover
		fireEvent.mouseEnter(deleteButton());
		fireEvent.click(deleteButton());
		await answer(
			"DELETE",
			itemUrl(DAILY.id),
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.deleted(DAILY.name)),
		);
		expect(screen.queryByText(SAVED_VIEWS_TEXT.deleteHint)).toBeNull();
	});

	it("deletes the shown view, clears the name and moves focus to it", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(DAILY);
		fireEvent.click(deleteButton());
		await answer(
			"DELETE",
			itemUrl(DAILY.id),
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_TEXT.deleted(DAILY.name)),
		);
		expect(nameField()).toHaveValue("");
		expect(nameField()).toHaveFocus();
		expect(select()).toHaveValue("");
		expect(
			within(select()).queryByRole("option", { name: DAILY.name }),
		).toBeNull();
	});

	it("the same view loaded again while its delete runs: gone after the answer", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(BY_ADAPTER);
		fireEvent.click(deleteButton());
		await waitFor(() =>
			expect(sent("DELETE", itemUrl(BY_ADAPTER.id))).toHaveLength(1),
		);
		fireEvent.click(screen.getByRole("button", { name: "other metrics" }));
		load(BY_ADAPTER);
		expect(select()).toHaveValue(BY_ADAPTER.id);
		await answer(
			"DELETE",
			itemUrl(BY_ADAPTER.id),
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		await waitFor(() => expect(select()).toHaveValue(""));
		expect(nameField()).toHaveValue("");
	});

	it("another view loaded while a delete runs: it stays shown with its name", async () => {
		await renderLoaded([DAILY, BY_ADAPTER]);
		load(BY_ADAPTER);
		fireEvent.click(deleteButton());
		await waitFor(() =>
			expect(sent("DELETE", itemUrl(BY_ADAPTER.id))).toHaveLength(1),
		);
		load(DAILY);
		await answer(
			"DELETE",
			itemUrl(BY_ADAPTER.id),
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		await waitFor(() =>
			expect(line()).toHaveTextContent(
				SAVED_VIEWS_TEXT.deleted(BY_ADAPTER.name),
			),
		);
		expect(select()).toHaveValue(DAILY.id);
		expect(nameField()).toHaveValue(DAILY.name);
	});
});

/** The one refresh `apiFetch` tries after a 401. */
const REFRESH = "/api/auth/refresh";

/** A string name matches the whole name, so «Please sign in again» never counts. */
const signInButtons = () =>
	screen.queryAllByRole("button", { name: NAV_TEXT.signIn });

async function answerExpired(method: string, url: string) {
	await answer(method, url, json(HTTP_UNAUTHORIZED, {}));
	await answer("POST", REFRESH, json(HTTP_UNAUTHORIZED, {}));
}

async function saveExpired() {
	typeName("New");
	fireEvent.click(saveButton());
	await answerExpired("POST", LIST);
	await waitFor(() =>
		expect(line()).toHaveTextContent(SAVED_VIEWS_ERROR_TEXT.session),
	);
}

describe("SavedViewsControls: an expired session", () => {
	it("a failed load offers Sign in in place of Try again", async () => {
		renderBlock();
		await answerExpired("GET", LIST);
		expect(
			await screen.findByText(SAVED_VIEWS_ERROR_TEXT.session),
		).toBeVisible();
		expect(
			screen.queryByRole("button", { name: SAVED_VIEWS_TEXT.retry }),
		).toBeNull();
		expect(signInButtons()).toHaveLength(1);
		fireEvent.click(signInButtons()[0]);
		expect(useAuth.getState().isLoggedIn).toBe(false);
	});

	it("a failed save offers one Sign in beside the line, not inside it", async () => {
		await renderLoaded([DAILY]);
		await saveExpired();
		expect(within(line()).queryByRole("button")).toBeNull();
		expect(signInButtons()).toHaveLength(1);
		fireEvent.click(signInButtons()[0]);
		expect(useAuth.getState().isLoggedIn).toBe(false);
	});

	it("a failed delete offers one Sign in", async () => {
		await renderLoaded([DAILY]);
		load(DAILY);
		fireEvent.click(deleteButton());
		await answerExpired("DELETE", itemUrl(DAILY.id));
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_ERROR_TEXT.session),
		);
		expect(signInButtons()).toHaveLength(1);
	});

	it("a failed reload and a failed save: still one Sign in", async () => {
		await renderLoaded([DAILY]);
		act(() => {
			void queryClient.invalidateQueries({ queryKey: savedViewsKey(USER_A) });
		});
		await answerExpired("GET", LIST);
		expect(
			await screen.findByText(SAVED_VIEWS_ERROR_TEXT.session),
		).toBeVisible();
		await saveExpired();
		expect(signInButtons()).toHaveLength(1);
	});

	it("another failure of a save offers no Sign in", async () => {
		await renderLoaded([DAILY]);
		typeName("New");
		fireEvent.click(saveButton());
		await answer("POST", LIST, json(HTTP_BAD_REQUEST, {}));
		await waitFor(() =>
			expect(line()).toHaveTextContent(SAVED_VIEWS_ERROR_TEXT.notAccepted),
		);
		expect(signInButtons()).toHaveLength(0);
	});

	it("typing a name takes Sign in away with the line", async () => {
		await renderLoaded([DAILY]);
		await saveExpired();
		typeName("Newer");
		expect(line()).toHaveTextContent("");
		expect(signInButtons()).toHaveLength(0);
	});

	it("loading a view takes Sign in away with the line", async () => {
		await renderLoaded([DAILY]);
		await saveExpired();
		load(DAILY);
		expect(line()).toHaveTextContent("");
		expect(signInButtons()).toHaveLength(0);
	});
});
