import {
	type BrowserContext,
	test as base,
	expect,
	type Page,
	type Request,
} from "@playwright/test";
import { isDayRequest } from "../src/test/statsAnswer";
import {
	AUDIENCE_SUMMARY,
	FEED,
	PNG_1X1,
	RIGHT_SLOT_ID,
	STORY_IMAGE_ORIGIN,
	TOP_SLOT_ID,
	USER,
} from "./mockData";

/**
 * Every test runs offline: the app's own static files are served by `vite preview`, every
 * backend path gets an answer from the mock table below, and nothing reaches another host.
 * A request that is not covered is recorded as a violation and fails the test at teardown
 * (a throw inside a route handler would only be logged, not fail the test).
 */

export type MockResponse = {
	status: number;
	/** A string is served as HTML, a `Buffer` as is with `contentType`, anything else as JSON. */
	body?: unknown;
	/** For a `Buffer` body, e.g. `image/png`. */
	contentType?: string;
	/**
	 * Extra response headers. Not for the type:
	 * `contentType` (or the body's own) wins over a `content-type` given here.
	 */
	headers?: Record<string, string>;
	/** The answer waits for this; set by `api.hold`, so a test can see the loading state. */
	gate?: Promise<void>;
};
export type MockHandler = (request: Request) => MockResponse;
type MockEntry = MockResponse | MockHandler;

/**
 * The paths `vite preview` (and Vercel) forward to the backend: `vite.config.ts` previewProxy.
 * Matched like Vite's proxy, by plain prefix, so `/apix` counts as a backend path too.
 */
const BACKEND_PREFIXES = ["/api", "/public", "/uploads", "/create-lineitem"];

/**
 * What `vite preview` may serve from the build. Any other same-origin request (a `fetch` to a
 * path outside the backend prefixes) would get `index.html` with 200, so it is a violation.
 */
const STATIC_RESOURCE_TYPES = new Set([
	"document",
	"script",
	"stylesheet",
	"image",
	"font",
	"media",
	"manifest",
]);

/**
 * Ad partners Prebid calls on its own (the Adtelligent and Bidmatic adapters). Blocked without a
 * violation: the auction then runs on the mocked own-server bid only, the same every run.
 */
const AD_PARTNER_HOSTS = [/(^|\.)adtelligent\.com$/, /^adapter\.bidmatic\.io$/];

/** Chrome's console text for anything the Content Security Policy blocked. */
const CSP_VIOLATION = /Content Security Policy/i;

/**
 * The Stats chart asks the table's path without a page. Under its own name, so a test about the
 * table's requests (`groupBy=day` in the last one, their count) never sees the chart's.
 */
export const STATS_BY_DAY = "GET /api/analytics/stats [by day]";

const HTTP_NOT_IMPLEMENTED = 501;
const HTTP_SERVER_ERROR = 500;

/**
 * `METHOD /path` → answer (`METHOD https://host/path` for a story picture). A test overrides an
 * entry with `api.set`.
 */
function defaultMocks(): Map<string, MockEntry> {
	return new Map<string, MockEntry>([
		["GET /api/feed", { status: 200, body: FEED }],
		// The picture of the lead story in FEED (story pictures load from their own host)
		[
			`GET ${STORY_IMAGE_ORIGIN}/1.png`,
			{ status: 200, contentType: "image/png", body: PNG_1X1 },
		],
		// A guest: the app asks only when the session hint is set, see `signIn`
		["GET /api/auth/me", { status: 401, body: { error: "Unauthorized" } }],
		[
			"POST /api/auth/refresh",
			{ status: 401, body: { error: "Unauthorized" } },
		],
		["POST /api/auth/logout", { status: 204 }],
		["POST /api/auth/login", { status: 200, body: USER }],
		["POST /api/auth/demo", { status: 200, body: USER }],
		// No direct-sold ad unless a test sets one
		["GET /api/bid", { status: 204 }],
		// The backend's Create ad form that /ads/create frames. Mocked for every test: one that opens
		// the page and ends at once otherwise failed whenever the frame's request came first. It
		// never posts `ready`, so the page keeps its loading state; a test of the form itself needs
		// its own entry
		[
			"GET /create-lineitem",
			{ status: 200, body: "<!doctype html><title>Create ad form</title>" },
		],
		["POST /api/analytics/events", { status: 204 }],
		// The Stats chart: no events unless a test sets some
		[STATS_BY_DAY, { status: 200, body: [] }],
		// Stats asks for it to name the reader's own ads
		["GET /api/adserver/line-items", { status: 200, body: { items: [] } }],
		["GET /api/analytics/summary", { status: 200, body: AUDIENCE_SUMMARY }],
	]);
}

/** A saved Statistics view as the backend keeps it: `contracts/saved-views-api.md`. */
export type SavedViewRecord = {
	id: string;
	name: string;
	groupBy: string[];
	metrics: string[];
	createdAt: string;
	updatedAt: string;
};
type SavedViewBody = Pick<SavedViewRecord, "name" | "groupBy" | "metrics">;

export const SAVED_VIEWS = "/api/analytics/saved-views";
const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const SAVED_VIEW_TIME = "2026-12-21T10:00:00.000Z";
/** The backend's rules for a body (contract «Body rules»). */
const GROUP_KEYS = ["day", "event", "adapter"];
const METRIC_KEYS = ["count", "wins", "bids", "cpmAvg"];
const NAME_MAX = 60;
/** Control and invisible (format) characters, which the backend refuses. */
const HIDDEN_CHARACTER = /[\p{Cc}\p{Cf}]/u;
export const SAVED_VIEWS_LIMIT = 20;

const errorAnswer = (status: number, error: string): MockResponse => ({
	status,
	body: { error, statusCode: status },
});
const NOT_FOUND = errorAnswer(HTTP_NOT_FOUND, "Not Found");

function validKeys(keys: string[], allowed: string[], min: number): boolean {
	return (
		keys.length >= min &&
		keys.length <= allowed.length &&
		new Set(keys).size === keys.length &&
		keys.every((k) => allowed.includes(k))
	);
}

/**
 * The three fields the backend keeps. Checked: no other field, a name the app already trimmed and
 * normalized, 1–60 characters (code points) with no control or format character, and the key
 * limits. A break fails the test (the backend drops extra fields and answers 400), because the app
 * must never send such a body. Not checked: the app's full name rules and its name-clash key.
 */
function savedViewBody(request: Request): SavedViewBody {
	const body: unknown = request.postDataJSON();
	if (typeof body !== "object" || body === null) {
		throw new Error(`saved view body is not an object: ${request.postData()}`);
	}
	const { name, groupBy, metrics, ...rest } = Object.fromEntries(
		Object.entries(body),
	);
	const isKeys = (v: unknown): v is string[] =>
		Array.isArray(v) && v.every((k) => typeof k === "string");
	if (typeof name !== "string" || !isKeys(groupBy) || !isKeys(metrics)) {
		throw new Error(`saved view body has wrong fields: ${request.postData()}`);
	}
	if (Object.keys(rest).length > 0) {
		throw new Error(`saved view body has extra fields: ${request.postData()}`);
	}
	const trimmed = name.trim().normalize("NFC");
	if (trimmed !== name) {
		throw new Error(
			`saved view name not trimmed or normalized: ${request.postData()}`,
		);
	}
	// Counted in characters (code points), as the app and the backend count
	if (
		trimmed.length === 0 ||
		[...trimmed].length > NAME_MAX ||
		HIDDEN_CHARACTER.test(trimmed) ||
		!validKeys(groupBy, GROUP_KEYS, 1) ||
		!validKeys(metrics, METRIC_KEYS, 0)
	) {
		throw new Error(`saved view body breaks the rules: ${request.postData()}`);
	}
	return { name: trimmed, groupBy, metrics };
}

/** Names are unique per account, case ignored. */
const nameKey = (name: string) => name.toLowerCase();
const NAME_TAKEN = errorAnswer(
	HTTP_CONFLICT,
	"A saved view with this name already exists",
);
const LIMIT_REACHED = errorAnswer(
	HTTP_CONFLICT,
	`Limit reached: at most ${SAVED_VIEWS_LIMIT} saved views per account. Delete one to add another.`,
);

export class ApiMock {
	private readonly entries = defaultMocks();
	/**
	 * The account's saved views, oldest first. GET lists them; POST adds one, PUT and DELETE by id
	 * change them, the way the backend does. A test seeds it with `addSavedView`.
	 */
	readonly savedViews: SavedViewRecord[] = [];
	private nextSavedViewId = 1;

	constructor() {
		this.entries.set(`GET ${SAVED_VIEWS}`, () => ({
			status: HTTP_OK,
			body: { items: this.savedViews },
		}));
		this.entries.set(`POST ${SAVED_VIEWS}`, (request) => {
			const body = savedViewBody(request);
			if (this.nameTaken(body.name, null)) return NAME_TAKEN;
			if (this.savedViews.length >= SAVED_VIEWS_LIMIT) return LIMIT_REACHED;
			return { status: HTTP_CREATED, body: this.addSavedView(body) };
		});
	}

	private nameTaken(name: string, exceptId: string | null): boolean {
		return this.savedViews.some(
			(v) => v.id !== exceptId && nameKey(v.name) === nameKey(name),
		);
	}

	/** Adds a view to the account and answers PUT / DELETE for its id. */
	addSavedView(body: SavedViewBody): SavedViewRecord {
		const view: SavedViewRecord = {
			id: `view-${this.nextSavedViewId++}`,
			...body,
			createdAt: SAVED_VIEW_TIME,
			updatedAt: SAVED_VIEW_TIME,
		};
		this.savedViews.push(view);
		const path = `${SAVED_VIEWS}/${view.id}`;
		this.entries.set(`PUT ${path}`, (request) => {
			const index = this.savedViews.findIndex((v) => v.id === view.id);
			if (index < 0) return NOT_FOUND;
			const body = savedViewBody(request);
			if (this.nameTaken(body.name, view.id)) return NAME_TAKEN;
			const updated = {
				...this.savedViews[index],
				...body,
				updatedAt: new Date().toISOString(),
			};
			this.savedViews[index] = updated;
			return { status: HTTP_OK, body: updated };
		});
		this.entries.set(`DELETE ${path}`, (request) => {
			// The backend answers 400 to an empty JSON body
			if (request.headers()["content-type"] !== undefined) {
				return errorAnswer(HTTP_BAD_REQUEST, "Bad Request");
			}
			const index = this.savedViews.findIndex((v) => v.id === view.id);
			if (index < 0) return NOT_FOUND;
			this.savedViews.splice(index, 1);
			return { status: HTTP_NO_CONTENT };
		});
		return view;
	}
	/** Every backend request the page made, as `METHOD /path?query`. */
	readonly calls: string[] = [];
	/** Ad partner requests that were blocked on purpose (see `AD_PARTNER_HOSTS`). */
	readonly blockedPartners: string[] = [];
	/** Releases of every `hold`, so teardown never leaves a request hanging. */
	private readonly releases: Array<() => void> = [];
	private readonly held = new Set<string>();

	set(key: string, entry: MockEntry): void {
		this.entries.set(key, entry);
	}

	get(key: string): MockEntry | undefined {
		return this.entries.get(key);
	}

	/**
	 * Holds every answer of `key` until the returned function is called: the test sees the
	 * loading state for as long as it needs, with no timer to race.
	 */
	hold(key: string): () => void {
		const entry = this.entries.get(key);
		if (!entry) throw new Error(`No mock to hold: ${key}`);
		// A second hold would replace the first gate, and the first release would do nothing
		if (this.held.has(key)) throw new Error(`Already held: ${key}`);
		this.held.add(key);
		let release: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		this.releases.push(release);
		this.entries.set(key, (request) => ({ ...answerOf(entry, request), gate }));
		return release;
	}

	releaseAll(): void {
		for (const release of this.releases) release();
	}

	count(key: string): number {
		return this.calls.filter((c) => c.split("?")[0] === key).length;
	}
}

function answerOf(entry: MockEntry, request: Request): MockResponse {
	return typeof entry === "function" ? entry(request) : entry;
}

function isBackendPath(pathname: string): boolean {
	return BACKEND_PREFIXES.some((p) => pathname.startsWith(p));
}

async function routeAll(
	context: BrowserContext,
	baseURL: string,
	api: ApiMock,
	violations: string[],
): Promise<void> {
	const own = new URL(baseURL);

	await context.route("**/*", async (route) => {
		const request = route.request();
		const url = new URL(request.url());

		if (url.protocol === "data:" || url.protocol === "blob:") {
			return route.continue();
		}

		// Story pictures come from the source sites: answered from the mock table by full URL
		const isStoryImage =
			url.origin === STORY_IMAGE_ORIGIN && request.resourceType() === "image";

		if (url.host !== own.host && !isStoryImage) {
			if (AD_PARTNER_HOSTS.some((h) => h.test(url.hostname))) {
				api.blockedPartners.push(url.hostname);
			} else {
				violations.push(`outside host: ${request.method()} ${url.href}`);
			}
			return route.abort("blockedbyclient");
		}

		if (!isStoryImage && !isBackendPath(url.pathname)) {
			if (STATIC_RESOURCE_TYPES.has(request.resourceType())) {
				return route.continue();
			}
			violations.push(
				`same-origin ${request.resourceType()} outside the backend: ${request.method()} ${url.pathname}`,
			);
			return route.fulfill({ status: HTTP_NOT_IMPLEMENTED });
		}

		const path = `${request.method()} ${url.pathname}`;
		const key = isStoryImage
			? `${request.method()} ${url.origin}${url.pathname}`
			: isDayRequest(url)
				? STATS_BY_DAY
				: path;
		api.calls.push(`${key}${url.search}`);
		const entry = api.get(key);
		if (!entry) {
			violations.push(
				`unmocked ${isStoryImage ? "story picture" : "backend path"}: ${key}`,
			);
			return route.fulfill({ status: HTTP_NOT_IMPLEMENTED });
		}

		let answer: MockResponse;
		try {
			answer = answerOf(entry, request);
		} catch (err: unknown) {
			// A throwing handler would only be logged by Playwright: make it fail the test
			const message = err instanceof Error ? err.message : String(err);
			violations.push(`mock handler threw: ${key}: ${message}`);
			return route.fulfill({ status: HTTP_SERVER_ERROR });
		}
		if (answer.gate) await answer.gate;
		const body =
			answer.body === undefined
				? { status: answer.status }
				: Buffer.isBuffer(answer.body)
					? {
							status: answer.status,
							contentType: answer.contentType ?? "application/octet-stream",
							body: answer.body,
						}
					: typeof answer.body === "string"
						? {
								status: answer.status,
								contentType: "text/html",
								body: answer.body,
							}
						: { status: answer.status, json: answer.body };
		const response = answer.headers
			? { ...body, headers: answer.headers }
			: body;
		// After a held answer the page may already be closed (test over): nothing to answer then
		await route.fulfill(response).catch(() => undefined);
	});

	// `context.route` never sees WebSockets: no part of the app opens one, so any is a violation
	await context.routeWebSocket(/.*/, (ws) => {
		violations.push(`websocket: ${ws.url()}`);
		void ws.close();
	});
}

type Fixtures = {
	api: ApiMock;
	/** Requests outside the mock table; must stay empty. A self-test may inspect and clear it. */
	violations: string[];
};

export const test = base.extend<Fixtures>({
	// biome-ignore lint/correctness/noEmptyPattern: Playwright reads fixture dependencies from this pattern
	violations: async ({}, use) => {
		const violations: string[] = [];
		await use(violations);
		expect(violations, "requests outside the mock table").toEqual([]);
	},
	api: async ({ context, baseURL, violations }, use) => {
		if (!baseURL) throw new Error("playwright.config.ts must set baseURL");
		const api = new ApiMock();
		await routeAll(context, baseURL, api, violations);
		try {
			await use(api);
		} finally {
			api.releaseAll();
		}
	},
	// Every page goes through the mock table, even in a test that never names `api`
	page: async ({ page, api, violations }, use) => {
		void api;
		// `vite preview` serves the vercel.json CSP. Chrome logs every blocked load, inline script,
		// style or eval as a console error, in the page and in every frame (also the ad frame
		// after it rewrote its document, where a DOM listener would be gone)
		page.on("console", (message) => {
			if (message.type() === "error" && CSP_VIOLATION.test(message.text())) {
				violations.push(
					`CSP in ${message.location().url || page.url()}: ${message.text()}`,
				);
			}
		});
		await use(page);
	},
});

export { expect };

/** Layout shift a page may add: a rounding error only (the same limit for every spec). */
export const CLS_LIMIT = 0.01;

/** The layout shift so far, counting shifts still queued in the observer. */
type ShiftWindow = Window & { __cls?: () => number };

/** Sums layout shifts not caused by input (as CLS does) from the first paint on. */
export async function trackShifts(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const w = window as ShiftWindow;
		let total = 0;
		const add = (entries: PerformanceEntryList) => {
			for (const entry of entries) {
				const shift = entry as PerformanceEntry & {
					value: number;
					hadRecentInput: boolean;
				};
				if (!shift.hadRecentInput) total += shift.value;
			}
		};
		const observer = new PerformanceObserver((list) => add(list.getEntries()));
		observer.observe({ type: "layout-shift", buffered: true });
		w.__cls = () => {
			add(observer.takeRecords());
			return total;
		};
	});
}

/** The shifts so far; one more frame first, so a shift from the last render is recorded too. */
export async function readShifts(page: Page): Promise<number> {
	return page.evaluate(async () => {
		await new Promise((done) => requestAnimationFrame(() => done(null)));
		return (window as ShiftWindow).__cls?.() ?? Number.NaN;
	});
}

/**
 * Signs in the mocked way: the session hint the app sets after sign-in, and `/auth/me` = the user.
 * The hint is set again on every navigation, so a spec that tests sign-out must not use this.
 */
export async function signIn(page: Page, api: ApiMock): Promise<void> {
	api.set("GET /api/auth/me", { status: 200, body: USER });
	await page.addInitScript(() => {
		localStorage.setItem("adtell_session", "1");
	});
}

export const E2E_AUCTION_ID = "e2e-auction";

/** A new auction for both slots, as the ad module and Prebid say it. */
export async function startAuction(page: Page, auctionId = E2E_AUCTION_ID) {
	await page.evaluate(
		({ auctionId, codes }) => {
			const say = (type: string, payload: unknown) =>
				window.dispatchEvent(
					new CustomEvent("ads:prebid", {
						detail: { ts: Date.now(), type, payload },
					}),
				);
			say(
				"hb:addAdUnits",
				codes.map((code) => ({ code })),
			);
			say("hb:auctionInit", { auctionId, adUnitCodes: codes });
		},
		{ auctionId, codes: [TOP_SLOT_ID, RIGHT_SLOT_ID] },
	);
}
