import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { LOAD_ERROR_TEXT } from "@/components/loadErrorText";
import { NAV_TEXT } from "@/components/nav/navText";
import { OFFLINE_TEXT } from "@/components/wakeUpText";
import { readStatsView } from "@/features/stats/utils/statsView";
import { queryClient } from "@/lib/query";
import { BUSY_TEXT } from "@/lib/requestError";
import { SESSION_HINT_KEY } from "@/lib/sessionHint";
import { PATHS } from "@/routes/paths";
import { useAuth } from "@/store/auth";
import { createFakeServer, jsonResponse as json } from "@/test/fakeServer";
import { withTimeZone } from "@/test/withTimeZone";
import { MY_ADS_URL } from "./api";
import MyAdsPage from "./MyAdsPage";
import {
	DELETE_DIALOG_TEXT,
	MY_ADS_ERROR_TEXT,
	MY_ADS_TEXT,
} from "./myAdsText";
import type { MyAd } from "./types";
import { myAdsKey } from "./useMyAds";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NOT_FOUND = 404;
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;
/** BE `MAX_NAME_LENGTH` (schemas.ts). */
const MAX_NAME_LENGTH = 200;

const SAME_TIME = "2026-12-13T18:02:00.000Z";
const UNICODE: MyAd = {
	id: "a1",
	name: "Реклама 🚀 зимова",
	sizes: ["300x250"],
	active: true,
	createdAt: "2026-12-14T06:27:00.000Z",
	preview: {
		kind: "image",
		url: "/api/creative-images/3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b",
	},
};
const LONG: MyAd = {
	id: "a3",
	name: `Winter sale ${"x".repeat(MAX_NAME_LENGTH - "Winter sale ".length)}`,
	sizes: ["728x90", "970x90"],
	active: false,
	createdAt: SAME_TIME,
	preview: { kind: "none" },
};
/** Same `createdAt` as LONG and a smaller id: the server's order is kept, never re-sorted. */
const NO_SIZE: MyAd = {
	id: "a2",
	name: "HTML creative",
	sizes: [],
	active: true,
	createdAt: SAME_TIME,
	preview: { kind: "html" },
};
const ADS = [UNICODE, LONG, NO_SIZE];

const server = createFakeServer();
const adUrl = (ad: MyAd) => `${MY_ADS_URL}/${ad.id}`;

function renderPage() {
	return render(
		<QueryClientProvider client={queryClient}>
			<MemoryRouter initialEntries={[PATHS.myAds]}>
				<MyAdsPage />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

async function renderWith(ads: unknown[], limit?: number) {
	renderPage();
	await server.answer("GET", MY_ADS_URL, json(HTTP_OK, { items: ads, limit }));
	if (ads.length) await screen.findByRole("table");
	else await screen.findByText(MY_ADS_TEXT.emptyTitle);
}

/** Gives a closing dialog time to leave the page, so «still there» means it stayed open. */
const SETTLE_MS = 200;
const settle = () =>
	act(() => new Promise<void>((resolve) => setTimeout(resolve, SETTLE_MS)));

const liveRegion = () => screen.getByRole("status");
const button = (name: string) => screen.getByRole("button", { name });
/** The visible name; the row's buttons repeat it only for screen readers. */
const nameOf = (ad: MyAd) =>
	screen.getByText(ad.name, { selector: "span:not(.sr-only)" });
const rowOf = (ad: MyAd) => {
	const row = nameOf(ad).closest("tr");
	if (!row) throw new Error(`no row for ${ad.id}`);
	return row;
};

async function openDialog(ad: MyAd) {
	const trigger = button(`${MY_ADS_TEXT.deleteAd} ${ad.name}`);
	trigger.focus();
	fireEvent.click(trigger);
	const dialog = await screen.findByRole("dialog", {
		name: DELETE_DIALOG_TEXT.title(ad.name),
	});
	return { trigger, dialog };
}

beforeAll(() => {
	// 5xx is retried twice by the page; no waiting between tries in tests
	queryClient.setDefaultOptions({ queries: { retryDelay: 0 } });
});

beforeEach(() => {
	server.reset();
	vi.stubGlobal("fetch", server.fetch);
	queryClient.clear();
	localStorage.setItem(SESSION_HINT_KEY, "1");
	useAuth.setState({ isLoggedIn: true, isLoading: false, userId: "u1" });
});
afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe("MyAdsPage — states", () => {
	it("loading: a busy region with a spoken label, never a blank page; the live region is there", () => {
		renderPage();
		expect(
			screen.getByRole("heading", { level: 1, name: MY_ADS_TEXT.title }),
		).toBeVisible();
		const busy = screen.getByText(MY_ADS_TEXT.loading).closest("[aria-busy]");
		expect(busy).toHaveAttribute("aria-busy", "true");
		expect(liveRegion()).toHaveAttribute("aria-live", "polite");
		expect(screen.queryByText(MY_ADS_TEXT.limitHint)).toBeNull();
	});

	it("empty: says so and links to Create ad once; no hint about the limit", async () => {
		await renderWith([]);
		expect(await screen.findByText(MY_ADS_TEXT.emptyTitle)).toBeVisible();
		const links = screen.getAllByRole("link", { name: "Create ad" });
		expect(links).toHaveLength(1);
		expect(links[0]).toHaveAttribute("href", PATHS.createAd);
		expect(screen.queryByText(MY_ADS_TEXT.limitHint)).toBeNull();
		expect(liveRegion()).toBeInTheDocument();
	});

	it("5xx after the retries: its own text and Try again, which loads the list", async () => {
		renderPage();
		for (let i = 0; i < 3; i++) {
			await waitFor(() =>
				expect(server.sent("GET", MY_ADS_URL)).toHaveLength(i + 1),
			);
			await server.answer(
				"GET",
				MY_ADS_URL,
				json(HTTP_SERVER_ERROR, { message: "db down" }),
			);
		}
		expect(
			await screen.findByRole("heading", {
				name: MY_ADS_ERROR_TEXT.loadTitle,
			}),
		).toBeVisible();
		expect(screen.queryByText("db down")).toBeNull();

		const retry = button(LOAD_ERROR_TEXT.retry);
		retry.focus();
		fireEvent.click(retry);
		// While it retries the error box stays, so the focused button is not swapped away
		await waitFor(() => expect(retry).toHaveAttribute("aria-disabled", "true"));
		expect(retry).toHaveFocus();
		await server.answer("GET", MY_ADS_URL, json(HTTP_OK, { items: [UNICODE] }));
		expect(await waitFor(() => nameOf(UNICODE))).toBeVisible();
		// The button is gone with the error; focus goes to the page title, not to <body>
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { level: 1, name: MY_ADS_TEXT.title }),
			).toHaveFocus(),
		);
	});

	it("Try again that fails again keeps focus on Try again", async () => {
		renderPage();
		await server.answer("GET", MY_ADS_URL, json(HTTP_TOO_MANY, {}));
		const retry = await screen.findByRole("button", {
			name: LOAD_ERROR_TEXT.retry,
		});
		retry.focus();
		fireEvent.click(retry);
		await server.answer("GET", MY_ADS_URL, json(HTTP_TOO_MANY, {}));
		await waitFor(() => expect(retry).not.toHaveAttribute("aria-disabled"));
		expect(retry).toHaveFocus();
		expect(screen.getByRole("alert")).toHaveTextContent(BUSY_TEXT);
	});

	it("a retry while offline says so and goes on when the network is back", async () => {
		renderPage();
		await server.answer("GET", MY_ADS_URL, json(HTTP_TOO_MANY, {}));
		await screen.findByText(BUSY_TEXT);
		try {
			act(() => onlineManager.setOnline(false));
			fireEvent.click(button(LOAD_ERROR_TEXT.retry));
			expect(await screen.findByText(OFFLINE_TEXT)).toBeVisible();
			expect(server.sent("GET", MY_ADS_URL)).toHaveLength(1);
		} finally {
			act(() => onlineManager.setOnline(true));
		}
		await waitFor(() => expect(server.sent("GET", MY_ADS_URL)).toHaveLength(2));
		await server.answer("GET", MY_ADS_URL, json(HTTP_OK, { items: [UNICODE] }));
		expect(await waitFor(() => nameOf(UNICODE))).toBeVisible();
	});

	it("a retry that succeeds after the reader moved on leaves the focus where it is", async () => {
		renderPage();
		await server.answer("GET", MY_ADS_URL, json(HTTP_TOO_MANY, {}));
		const retry = await screen.findByRole("button", {
			name: LOAD_ERROR_TEXT.retry,
		});
		retry.focus();
		fireEvent.click(retry);
		const elsewhere = document.createElement("button");
		document.body.append(elsewhere);
		try {
			elsewhere.focus();
			await server.answer(
				"GET",
				MY_ADS_URL,
				json(HTTP_OK, { items: [UNICODE] }),
			);
			expect(await waitFor(() => nameOf(UNICODE))).toBeVisible();
			expect(elsewhere).toHaveFocus();
		} finally {
			elsewhere.remove();
		}
	});

	it("429: the shared busy text, asked once (not retried)", async () => {
		renderPage();
		await server.answer("GET", MY_ADS_URL, json(HTTP_TOO_MANY, {}));
		expect(await screen.findByRole("alert")).toHaveTextContent(BUSY_TEXT);
		expect(server.sent("GET", MY_ADS_URL)).toHaveLength(1);
		expect(button(LOAD_ERROR_TEXT.retry)).toBeVisible();
	});

	it("401 after the refresh: «Your session has expired.» and Sign in, which ends the session here", async () => {
		renderPage();
		await server.answer("GET", MY_ADS_URL, json(HTTP_UNAUTHORIZED, {}));
		await server.answer(
			"POST",
			"/api/auth/refresh",
			json(HTTP_UNAUTHORIZED, {}),
		);
		expect(
			await screen.findByText(MY_ADS_ERROR_TEXT.loadSession),
		).toBeVisible();
		expect(
			screen.queryByRole("button", { name: LOAD_ERROR_TEXT.retry }),
		).toBeNull();

		fireEvent.click(button(NAV_TEXT.signIn));
		expect(useAuth.getState().isLoggedIn).toBe(false);
		expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
	});

	it("401, then a refresh the server could not do (503): unavailable with Try again, not Sign in", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: string) =>
				json(url.endsWith("/auth/refresh") ? 503 : HTTP_UNAUTHORIZED, {}),
			),
		);
		renderPage();
		expect(
			await screen.findByRole("heading", {
				name: MY_ADS_ERROR_TEXT.loadTitle,
			}),
		).toBeVisible();
		expect(button(LOAD_ERROR_TEXT.retry)).toBeEnabled();
		expect(screen.queryByRole("button", { name: NAV_TEXT.signIn })).toBeNull();
		expect(localStorage.getItem(SESSION_HINT_KEY)).toBe("1");
	});

	it("success: each row shows its creative's preview before the name", async () => {
		await renderWith(ADS);
		const [first] = within(rowOf(UNICODE)).getAllByRole("cell");
		const image = first.querySelector("img");
		expect(image).toHaveAttribute(
			"src",
			UNICODE.preview.kind === "image" ? UNICODE.preview.url : "",
		);
		expect(
			image?.compareDocumentPosition(within(first).getByText(UNICODE.name)),
		).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
		expect(
			within(rowOf(NO_SIZE)).getByText(MY_ADS_TEXT.previewHtml),
		).toBeInTheDocument();
		expect(
			within(rowOf(LONG)).getByText(MY_ADS_TEXT.previewNone),
		).toBeInTheDocument();
		expect(rowOf(NO_SIZE).querySelector("img, iframe")).toBeNull();
		expect(rowOf(LONG).querySelector("img")).toBeNull();
	});

	it("success: rows in the server's order with name, sizes, status as text and date", async () => {
		await renderWith(ADS);
		const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
		// The preview box is decorative: the first cell is named by the ad's name only
		rows.forEach((r, i) => {
			expect(within(r).getAllByRole("cell")[0]).toHaveAccessibleName(
				ADS[i].name,
			);
		});

		expect(within(rowOf(UNICODE)).getByText("300×250")).toBeVisible();
		// On phones the card cells are named for screen readers (hidden from `lg` by CSS)
		expect(within(rowOf(UNICODE)).getAllByRole("cell")[1]).toHaveTextContent(
			`${MY_ADS_TEXT.columnSize}: 300×250`,
		);
		expect(within(rowOf(LONG)).getByText("728×90, 970×90")).toBeVisible();
		expect(within(rowOf(NO_SIZE)).getAllByText(MY_ADS_TEXT.none)).toHaveLength(
			1,
		);
		expect(within(rowOf(UNICODE)).getByText(MY_ADS_TEXT.active)).toBeVisible();
		expect(within(rowOf(LONG)).getByText(MY_ADS_TEXT.paused)).toBeVisible();
		// UTC: the test setup pins the zone
		expect(
			within(rowOf(UNICODE)).getByText("14 Dec 2026, 06:27"),
		).toHaveAttribute("datetime", UNICODE.createdAt);
		// A name the full BE length is all there
		expect(nameOf(LONG)).toBeVisible();

		expect(screen.getByText(MY_ADS_TEXT.limitHint)).toBeVisible();
		expect(screen.getByRole("link", { name: "Create ad" })).toHaveAttribute(
			"href",
			PATHS.createAd,
		);
	});

	it("says how many places are used, what the states mean and who sees the ads", async () => {
		await renderWith(ADS, 20);
		expect(
			screen.getByText("3 of 20 ads used.").parentElement,
		).toHaveTextContent(
			"3 of 20 ads used. Only deleting an ad frees a place; a paused ad still counts.",
		);
		expect(
			screen.getByText(
				"Active ads take part in auctions. Paused ads are never shown. The site owner's ads are shown to everyone. Any other ad is shown only in the account that created it, while signed in.",
			),
		).toBeVisible();
		expect(screen.queryByText(MY_ADS_TEXT.limitHint)).toBeNull();
	});

	it("more ads than the limit (it was lowered): the true numbers", async () => {
		await renderWith(ADS, 2);
		expect(screen.getByText(/^3 of 2 ads used\./)).toBeVisible();
	});

	it.each([
		[
			"a price, no countries, no cap",
			{ minCpm: 1, maxCpm: 2.4, geo: [], frequencyPerDay: null },
			"2.40 USD CPM All countries No daily cap",
		],
		[
			"a small price, countries, a cap",
			{ minCpm: 0.005, maxCpm: null, geo: ["UA", "PL"], frequencyPerDay: 3 },
			"0.005 USD CPM Shown in UA, PL 3 a day per visitor",
		],
		[
			"no price",
			{ minCpm: null, maxCpm: null, geo: ["DE"], frequencyPerDay: 0 },
			"No price set Shown in DE No daily cap",
		],
	])("the line under the name: %s", async (_, served, line) => {
		await renderWith([{ ...UNICODE, ...served }]);
		expect(nameOf(UNICODE).nextElementSibling).toHaveTextContent(line);
	});

	it("«Statistics» opens that ad over the 8 days that exist", async () => {
		vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T10:00Z") });
		try {
			await renderWith(ADS);
			const href = screen
				.getByRole("link", { name: `${MY_ADS_TEXT.statistics} ${LONG.name}` })
				.getAttribute("href");
			const url = new URL(href ?? "", "https://site.test");
			expect(url.pathname).toBe(PATHS.stats);
			expect(readStatsView(url.search)).toMatchObject({
				from: "2026-12-07",
				to: "2026-12-14",
				filters: { creativeId: LONG.id },
			});
		} finally {
			vi.useRealTimers();
		}
	});

	it("shows Created in the visitor's zone (switches TZ at runtime)", async () => {
		await withTimeZone("Europe/Prague", async () => {
			await renderWith(ADS);
			expect(
				within(rowOf(UNICODE)).getByText("14 Dec 2026, 07:27"),
			).toHaveAttribute("datetime", UNICODE.createdAt);
		});
	});

	it("each row's buttons carry the ad name, emoji and all", async () => {
		await renderWith(ADS);
		expect(button(`${MY_ADS_TEXT.pause} ${UNICODE.name}`)).toBeVisible();
		expect(button(`${MY_ADS_TEXT.resume} ${LONG.name}`)).toBeVisible();
		expect(button(`${MY_ADS_TEXT.deleteAd} ${UNICODE.name}`)).toBeVisible();
		// Quiet on every row; only the dialog's Delete is solid red
		expect(button(`${MY_ADS_TEXT.deleteAd} ${UNICODE.name}`)).toHaveClass(
			"text-danger",
		);
		expect(
			button(`${MY_ADS_TEXT.deleteAd} ${UNICODE.name}`).className,
		).not.toMatch(/\bbg-red-/);
	});
});

describe("MyAdsPage — Pause / Resume", () => {
	it("sends {active:false} once for a double press, waits, then shows the server's answer", async () => {
		await renderWith(ADS);
		const pause = button(`${MY_ADS_TEXT.pause} ${UNICODE.name}`);
		fireEvent.click(pause);
		fireEvent.click(pause);

		await server.expectSentOnce("PATCH", adUrl(UNICODE));
		expect(server.sent("PATCH", adUrl(UNICODE))[0].body).toEqual({
			active: false,
		});
		const waiting = await screen.findByRole("button", {
			name: `${MY_ADS_TEXT.pausing} ${UNICODE.name}`,
		});
		expect(waiting).toHaveAttribute("aria-disabled", "true");
		// Only that row waits
		expect(button(`${MY_ADS_TEXT.pause} ${NO_SIZE.name}`)).not.toHaveAttribute(
			"aria-disabled",
		);
		// No guess while waiting
		expect(within(rowOf(UNICODE)).getByText(MY_ADS_TEXT.active)).toBeVisible();

		await server.answer(
			"PATCH",
			adUrl(UNICODE),
			json(HTTP_OK, { ...UNICODE, active: false }),
		);
		expect(
			await screen.findByRole("button", {
				name: `${MY_ADS_TEXT.resume} ${UNICODE.name}`,
			}),
		).toBeVisible();
		expect(within(rowOf(UNICODE)).getByText(MY_ADS_TEXT.paused)).toBeVisible();
		// The new button name is not read out while it keeps focus; the live region says it
		expect(liveRegion()).toHaveTextContent(MY_ADS_TEXT.pausedNotice);
	});

	it("keeps keyboard focus on the button while it waits", async () => {
		await renderWith(ADS);
		const pause = button(`${MY_ADS_TEXT.pause} ${UNICODE.name}`);
		pause.focus();
		fireEvent.click(pause);
		await screen.findByRole("button", {
			name: `${MY_ADS_TEXT.pausing} ${UNICODE.name}`,
		});
		expect(pause).toHaveFocus();
		expect(pause).not.toBeDisabled();
	});

	it("Resume sends {active:true}", async () => {
		await renderWith(ADS);
		fireEvent.click(button(`${MY_ADS_TEXT.resume} ${LONG.name}`));
		await server.expectSentOnce("PATCH", adUrl(LONG));
		expect(server.sent("PATCH", adUrl(LONG))[0].body).toEqual({ active: true });
		await server.answer(
			"PATCH",
			adUrl(LONG),
			json(HTTP_OK, { ...LONG, active: true }),
		);
		await waitFor(() =>
			expect(liveRegion()).toHaveTextContent(MY_ADS_TEXT.resumedNotice),
		);
	});

	it("404: «This ad no longer exists.» and the row goes after the reload", async () => {
		await renderWith(ADS);
		fireEvent.click(button(`${MY_ADS_TEXT.pause} ${UNICODE.name}`));
		await server.answer("PATCH", adUrl(UNICODE), json(HTTP_NOT_FOUND, {}));
		await waitFor(() =>
			expect(liveRegion()).toHaveTextContent(MY_ADS_ERROR_TEXT.gone),
		);

		await waitFor(() => expect(server.sent("GET", MY_ADS_URL)).toHaveLength(2));
		await server.answer(
			"GET",
			MY_ADS_URL,
			json(HTTP_OK, { items: [LONG, NO_SIZE] }),
		);
		await waitFor(() => expect(screen.queryByTitle(UNICODE.name)).toBeNull());
	});

	it.each([
		["500", HTTP_SERVER_ERROR, MY_ADS_ERROR_TEXT.updateFailed],
		["429", HTTP_TOO_MANY, BUSY_TEXT],
	])("%s: its message, the row unchanged", async (_, status, text) => {
		await renderWith(ADS);
		fireEvent.click(button(`${MY_ADS_TEXT.pause} ${UNICODE.name}`));
		await server.answer("PATCH", adUrl(UNICODE), json(status, {}));
		await waitFor(() => expect(liveRegion()).toHaveTextContent(text));
		expect(button(`${MY_ADS_TEXT.pause} ${UNICODE.name}`)).toBeVisible();
		expect(within(rowOf(UNICODE)).getByText(MY_ADS_TEXT.active)).toBeVisible();
	});

	it("401: the session message with Sign in, no Try again", async () => {
		await renderWith(ADS);
		fireEvent.click(button(`${MY_ADS_TEXT.pause} ${UNICODE.name}`));
		await server.answer("PATCH", adUrl(UNICODE), json(HTTP_UNAUTHORIZED, {}));
		await server.answer(
			"POST",
			"/api/auth/refresh",
			json(HTTP_UNAUTHORIZED, {}),
		);
		await waitFor(() =>
			expect(liveRegion()).toHaveTextContent(MY_ADS_ERROR_TEXT.session),
		);
		expect(
			within(liveRegion()).getByRole("button", { name: NAV_TEXT.signIn }),
		).toBeVisible();
	});
});

describe("MyAdsPage — Delete", () => {
	it("opens a named dialog with focus on Cancel and no other close button", async () => {
		await renderWith(ADS);
		const { dialog } = await openDialog(UNICODE);
		expect(dialog).toHaveAttribute("aria-modal", "true");
		await waitFor(() =>
			expect(button(DELETE_DIALOG_TEXT.cancel)).toHaveFocus(),
		);
		expect(
			within(dialog)
				.getAllByRole("button")
				.map((b) => b.textContent),
		).toEqual([DELETE_DIALOG_TEXT.cancel, DELETE_DIALOG_TEXT.confirm]);
		// The confirm step keeps the solid red the rows no longer use
		expect(
			within(dialog).getByRole("button", { name: DELETE_DIALOG_TEXT.confirm }),
		).toHaveClass("bg-red-700");
		expect(server.sent("DELETE", adUrl(UNICODE))).toHaveLength(0);
	});

	it.each([
		["Cancel", () => fireEvent.click(button(DELETE_DIALOG_TEXT.cancel))],
		[
			"Esc",
			() =>
				fireEvent.keyDown(button(DELETE_DIALOG_TEXT.cancel), { key: "Escape" }),
		],
	])(
		"%s closes it with no request and focus back on the row's button",
		async (_, close) => {
			await renderWith(ADS);
			const { trigger } = await openDialog(UNICODE);
			await waitFor(() =>
				expect(button(DELETE_DIALOG_TEXT.cancel)).toHaveFocus(),
			);
			close();
			await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
			await waitFor(() => expect(trigger).toHaveFocus());
			expect(server.sent("DELETE", adUrl(UNICODE))).toHaveLength(0);
			expect(nameOf(UNICODE)).toBeVisible();
		},
	);

	it("confirm: one DELETE for a double press; while it runs Esc does nothing; then the row goes, «Ad deleted.» is said and focus lands on the title", async () => {
		await renderWith(ADS);
		await openDialog(UNICODE);
		const confirm = button(DELETE_DIALOG_TEXT.confirm);
		// Two presses before React re-renders: the second is ignored, and not read as «deleted»
		act(() => {
			confirm.click();
			confirm.click();
		});
		await server.expectSentOnce("DELETE", adUrl(UNICODE));
		await settle();
		expect(screen.getByRole("dialog")).toBeInTheDocument();
		expect(liveRegion()).not.toHaveTextContent(MY_ADS_TEXT.deleted);

		const deleting = await screen.findByRole("button", {
			name: DELETE_DIALOG_TEXT.deleting,
		});
		expect(deleting).toHaveAttribute("aria-disabled", "true");
		expect(button(DELETE_DIALOG_TEXT.cancel)).toHaveAttribute(
			"aria-disabled",
			"true",
		);
		fireEvent.keyDown(deleting, { key: "Escape" });
		fireEvent.click(button(DELETE_DIALOG_TEXT.cancel));
		// Long enough for a closing dialog to be gone (see the Cancel / Esc tests)
		await settle();
		expect(screen.getByRole("dialog")).toBeInTheDocument();

		await server.answer(
			"DELETE",
			adUrl(UNICODE),
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(screen.queryByTitle(UNICODE.name)).toBeNull();
		expect(liveRegion()).toHaveTextContent(MY_ADS_TEXT.deleted);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { level: 1, name: MY_ADS_TEXT.title }),
			).toHaveFocus(),
		);
	});

	it("404 counts as deleted", async () => {
		await renderWith(ADS);
		await openDialog(UNICODE);
		fireEvent.click(button(DELETE_DIALOG_TEXT.confirm));
		await server.answer("DELETE", adUrl(UNICODE), json(HTTP_NOT_FOUND, {}));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(screen.queryByTitle(UNICODE.name)).toBeNull();
		expect(liveRegion()).toHaveTextContent(MY_ADS_TEXT.deleted);
	});

	it("the last ad deleted: the empty state shows and «Ad deleted.» is still said", async () => {
		await renderWith([UNICODE]);
		await openDialog(UNICODE);
		fireEvent.click(button(DELETE_DIALOG_TEXT.confirm));
		await server.answer(
			"DELETE",
			adUrl(UNICODE),
			new Response(null, { status: HTTP_NO_CONTENT }),
		);
		expect(await screen.findByText(MY_ADS_TEXT.emptyTitle)).toBeVisible();
		expect(liveRegion()).toHaveTextContent(MY_ADS_TEXT.deleted);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { level: 1, name: MY_ADS_TEXT.title }),
			).toHaveFocus(),
		);
	});

	it.each([
		["500", HTTP_SERVER_ERROR, MY_ADS_ERROR_TEXT.deleteFailed],
		["429", HTTP_TOO_MANY, BUSY_TEXT],
	])(
		"%s: the error inside the dialog, which stays; the row stays",
		async (_, status, text) => {
			await renderWith(ADS);
			const { dialog } = await openDialog(UNICODE);
			fireEvent.click(button(DELETE_DIALOG_TEXT.confirm));
			await server.answer("DELETE", adUrl(UNICODE), json(status, {}));
			expect(await within(dialog).findByRole("alert")).toHaveTextContent(text);
			expect(screen.getByRole("dialog")).toBeVisible();
			expect(button(DELETE_DIALOG_TEXT.confirm)).not.toHaveAttribute(
				"aria-disabled",
			);
			expect(rowOf(UNICODE)).toBeInTheDocument();
		},
	);

	it("401: Sign in inside the dialog", async () => {
		await renderWith(ADS);
		const { dialog } = await openDialog(UNICODE);
		fireEvent.click(button(DELETE_DIALOG_TEXT.confirm));
		await server.answer("DELETE", adUrl(UNICODE), json(HTTP_UNAUTHORIZED, {}));
		await server.answer(
			"POST",
			"/api/auth/refresh",
			json(HTTP_UNAUTHORIZED, {}),
		);
		const alert = await within(dialog).findByRole("alert");
		expect(alert).toHaveTextContent(MY_ADS_ERROR_TEXT.session);
		fireEvent.click(
			within(alert).getByRole("button", { name: NAV_TEXT.signIn }),
		);
		expect(useAuth.getState().isLoggedIn).toBe(false);
		expect(localStorage.getItem(SESSION_HINT_KEY)).toBeNull();
	});

	it("opening Delete clears the message left by an earlier action", async () => {
		await renderWith(ADS);
		fireEvent.click(button(`${MY_ADS_TEXT.pause} ${UNICODE.name}`));
		await server.answer("PATCH", adUrl(UNICODE), json(HTTP_SERVER_ERROR, {}));
		await waitFor(() =>
			expect(liveRegion()).toHaveTextContent(MY_ADS_ERROR_TEXT.updateFailed),
		);
		await openDialog(NO_SIZE);
		expect(liveRegion()).toHaveTextContent("");
	});

	it("an ad already gone from the list while the dialog is open: confirm still ends well (404 = done)", async () => {
		await renderWith(ADS);
		await openDialog(UNICODE);
		// A reload the test answers below; not awaited, it waits for that answer
		act(() => {
			void queryClient.invalidateQueries({ queryKey: myAdsKey("u1") });
		});
		await server.answer(
			"GET",
			MY_ADS_URL,
			json(HTTP_OK, { items: [LONG, NO_SIZE] }),
		);
		fireEvent.click(button(DELETE_DIALOG_TEXT.confirm));
		await server.answer("DELETE", adUrl(UNICODE), json(HTTP_NOT_FOUND, {}));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(liveRegion()).toHaveTextContent(MY_ADS_TEXT.deleted);
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { level: 1, name: MY_ADS_TEXT.title }),
			).toHaveFocus(),
		);
	});
});

describe("MyAdsPage — a reload that fails", () => {
	it("keeps the list already shown instead of replacing it with the error", async () => {
		await renderWith(ADS);
		fireEvent.click(button(`${MY_ADS_TEXT.pause} ${UNICODE.name}`));
		await server.answer("PATCH", adUrl(UNICODE), json(HTTP_NOT_FOUND, {}));
		for (let i = 0; i < 3; i++) {
			await waitFor(() =>
				expect(server.sent("GET", MY_ADS_URL)).toHaveLength(i + 2),
			);
			await server.answer("GET", MY_ADS_URL, json(HTTP_SERVER_ERROR, {}));
		}
		await settle();
		expect(screen.getByRole("table")).toBeVisible();
		expect(
			screen.queryByRole("heading", { name: MY_ADS_ERROR_TEXT.loadTitle }),
		).toBeNull();
		expect(liveRegion()).toHaveTextContent(MY_ADS_ERROR_TEXT.gone);
		// …and says the reload failed, instead of staying silent
		expect(liveRegion()).toHaveTextContent(MY_ADS_ERROR_TEXT.loadFailed);
	});
});
