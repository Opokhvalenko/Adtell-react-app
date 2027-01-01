import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { AUTH_TEXT } from "@/components/AuthLayout";
import {
	AD_SLOT_IDS,
	HOUSE_SLOT_IDS,
	INLINE_SLOT_ID,
	RIGHT_SLOT_ID,
	TOP_SLOT_ID,
} from "@/components/ads/placements";
import { AD_REGION_TEXT } from "@/components/ads/regionText";
import { FOOTER_TEXT } from "@/components/Footer";
import { BRAND_NAME } from "@/components/Logo";
import { NAV_TEXT } from "@/components/nav/navText";
import { AD_DEMO_TEXT } from "@/features/ads/AdDemo";
import { ADVERTISE_TEXT } from "@/features/advertise/text";
import { LOGIN_TEXT, REGISTER_TEXT } from "@/features/auth/AuthForm";
import { ABOUT_TEXT, PRIVACY_TEXT } from "@/features/info/infoText";
import { markAdsBooted, resetAdsBootForTests } from "@/lib/ads/boot";
import { justLeftFor, leavePage } from "@/lib/leavePage";
import { SESSION_HINT_KEY } from "@/lib/sessionHint";
import { useAuth } from "@/store/auth";
import { routes } from "./AppRoutes";
import { NOT_FOUND_TEXT } from "./NotFound";
import { PATHS } from "./paths";

// The route is what is tested here, not the stats page (it has its own tests)
vi.mock("@/features/stats/StatsPage", () => ({
	default: () => <h1>Stats page</h1>,
}));

vi.mock("@/lib/leavePage", async () => ({
	// The key is real: the Privacy page names it
	LAST_HOP_KEY: (
		await vi.importActual<typeof import("@/lib/leavePage")>("@/lib/leavePage")
	).LAST_HOP_KEY,
	leavePage: vi.fn(),
	justLeftFor: vi.fn(() => false),
	forgetServerPageTrip: vi.fn(),
}));

let lastRouter: ReturnType<typeof createMemoryRouter> | undefined;

/** A backend that is still asleep: no request ever answers. */
const sleepingBackend = vi.fn(
	(_input: RequestInfo | URL, _init?: RequestInit) =>
		new Promise<Response>(() => {}),
);

function renderAt(path: string) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	lastRouter = router;
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
}

beforeEach(() => {
	sleepingBackend.mockClear();
	vi.stubGlobal("fetch", sleepingBackend);
	localStorage.setItem(SESSION_HINT_KEY, "1");
	useAuth.setState({ isLoggedIn: false, isLoading: true });
});

afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe("app shell while the backend wakes up", () => {
	it("shows the header and the feed's loading state, not a full-page spinner", async () => {
		renderAt("/");

		expect(
			await screen.findByRole("link", { name: BRAND_NAME }),
		).toBeInTheDocument();
		expect(await screen.findByText("Loading news...")).toBeInTheDocument();
		// Only the sign-in area waits for the session check; the menu and theme are there at once
		expect(screen.getByTestId("auth-placeholder")).toBeInTheDocument();
		const nav = screen.getByRole("navigation", { name: "Main" });
		expect(within(nav).getByRole("link", { name: "News" })).toBeInTheDocument();
		expect(screen.getByRole("button", { name: "Menu" })).toBeInTheDocument();
	});

	it("a guest (no hint) never calls the auth API", async () => {
		localStorage.clear();
		useAuth.setState({ isLoggedIn: false, isLoading: false });

		renderAt("/");

		expect(await screen.findByText("Loading news...")).toBeInTheDocument();
		const urls = sleepingBackend.mock.calls.map(([url]) => String(url));
		expect(urls.some((u) => u.includes("/auth/"))).toBe(false);
		expect(urls.some((u) => u.includes("/feed"))).toBe(true);
	});

	it("a page that needs a session says it is checking, inside the frame", async () => {
		renderAt("/stats");

		expect(
			await screen.findByRole("link", { name: BRAND_NAME }),
		).toBeInTheDocument();
		expect(screen.getByText("Checking your session...")).toBeInTheDocument();
	});

	it("a signed-in deep link to /stats loads the lazy page", async () => {
		useAuth.setState({ isLoggedIn: true, isLoading: false });

		renderAt("/stats");

		expect(
			await screen.findByRole("heading", { name: "Stats page" }),
		).toBeInTheDocument();
		expect(
			screen.queryByText("Checking your session..."),
		).not.toBeInTheDocument();
	});
});

describe("page frame", () => {
	it("has one banner, one main and one contentinfo landmark", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/");

		await screen.findByText("Loading news...");
		// jsdom calls every <header> a banner; a browser does not for one inside a <section>
		// (HTML-AAM), such as the feed's own header, so only the others are counted
		expect(
			screen.getAllByRole("banner").filter((el) => !el.closest("section")),
		).toHaveLength(1);
		expect(screen.getAllByRole("main")).toHaveLength(1);
		expect(screen.getAllByRole("contentinfo")).toHaveLength(1);
	});

	it("sign-in pages show one logo and one tagline, the logo not hidden on phones", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/login");

		const main = await screen.findByRole("main");
		await within(main).findByRole("heading", { name: LOGIN_TEXT.title });
		const logos = within(main).getAllByText(BRAND_NAME);
		expect(logos).toHaveLength(1);
		// jsdom draws no CSS: a plain `hidden` ancestor is what hides it below `lg`
		expect(logos[0].closest(".hidden")).toBeNull();
		// The query reads the no-break space of the tagline as a plain one
		const tagline = AUTH_TEXT.lead.replace("\u00a0", " ");
		expect(within(main).getAllByText(tagline)).toHaveLength(1);
	});

	it("sign-in pages claim only what the site does", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/login");

		const main = await screen.findByRole("main");
		await within(main).findByRole("heading", { name: LOGIN_TEXT.title });
		// Literal texts: ads are not on every page, and Stats counts the whole site, not one account
		expect(main.textContent).not.toContain("behind every page");
		expect(main.textContent).not.toContain("your ad stats");
		expect(
			within(main).getByText(
				"News with a live ad auction next to the stories.",
			),
		).toBeInTheDocument();
		expect(
			within(main).getByText("See the site's ad event stats"),
		).toBeInTheDocument();
	});

	it("the top ad sits in its own named landmark, not loose between header and main", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/");

		await screen.findByText("Loading news...");
		const top = screen.getByRole("complementary", { name: AD_REGION_TEXT.top });
		expect(top.querySelector(`#${TOP_SLOT_ID}`)).not.toBeNull();
		// Every ad landmark has its own name (axe landmark-unique)
		const names = screen
			.getAllByRole("complementary")
			.map((el) => el.getAttribute("aria-label"));
		expect(new Set(names).size).toBe(names.length);
	});

	it("/advertise is public: a guest sees it while the session is still checked", async () => {
		renderAt("/advertise");

		expect(
			await screen.findByRole("heading", {
				level: 1,
				name: ADVERTISE_TEXT.title,
			}),
		).toBeInTheDocument();
		expect(
			screen.queryByText("Checking your session..."),
		).not.toBeInTheDocument();
		const nav = screen.getByRole("navigation", { name: NAV_TEXT.mainNav });
		expect(
			within(nav).getByRole("link", { name: NAV_TEXT.advertise }),
		).toHaveAttribute("aria-current", "page");
		// The audience request goes to the public summary route, not to the signed-in stats
		const urls = sleepingBackend.mock.calls.map(([url]) => String(url));
		expect(urls.some((u) => u.endsWith("/analytics/summary"))).toBe(true);
		expect(urls.some((u) => u.includes("/analytics/stats"))).toBe(false);
	});

	it.each([
		["/about", ABOUT_TEXT],
		["/privacy", PRIVACY_TEXT],
	])(
		"%s is a static reader page: one h1, its own tab title, linked from the footer",
		async (path, text) => {
			useAuth.setState({ isLoggedIn: false, isLoading: false });
			renderAt(path);

			expect(
				await screen.findByRole("heading", { level: 1, name: text.title }),
			).toBeInTheDocument();
			expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
			expect(document.title).toBe(text.documentTitle);
			const footer = screen.getByRole("contentinfo");
			expect(
				within(footer).getByRole("link", { name: FOOTER_TEXT.about }),
			).toHaveAttribute("href", PATHS.about);
			expect(
				within(footer).getByRole("link", { name: FOOTER_TEXT.privacy }),
			).toHaveAttribute("href", PATHS.privacy);
		},
	);

	it("the removed /news/:id/modal preview shows the 404 page, not the article", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/news/a1/modal");

		expect(
			await screen.findByRole("heading", { name: NOT_FOUND_TEXT.title }),
		).toBeInTheDocument();
		expect(screen.getByText("/news/a1/modal")).toBeInTheDocument();
	});

	it("an unknown address shows a 404 page instead of jumping home", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/definitely-missing?x=1");

		expect(
			await screen.findByRole("heading", { name: NOT_FOUND_TEXT.title }),
		).toBeInTheDocument();
		expect(screen.getByText("/definitely-missing")).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: NOT_FOUND_TEXT.home }),
		).toHaveAttribute("href", "/");
		expect(screen.queryByText("Loading news...")).not.toBeInTheDocument();
		// Inside the normal frame, so the header still offers the way out
		expect(screen.getAllByRole("banner")).toHaveLength(1);
		expect(document.title).toBe(NOT_FOUND_TEXT.documentTitle);
	});
});

/** An awake backend: demo sign-in and /me succeed, the rest never answers (not under test). */
const awakeBackend = vi.fn((input: RequestInfo | URL) => {
	const url = String(input);
	if (
		url.endsWith("/auth/demo") ||
		url.endsWith("/auth/register") ||
		url.endsWith("/auth/me")
	) {
		return Promise.resolve(
			new Response(JSON.stringify({ id: "1", email: "demo@example.com" }), {
				status: 200,
				headers: { "content-type": "application/json" },
			}),
		);
	}
	return new Promise<Response>(() => {});
});

describe("after signing in", () => {
	// The forms are lazy routes: load them once up front so the first findBy does not race a
	// cold transform (react-hook-form + zod) against its wait time (3 s, src/test/setup.ts)
	beforeAll(async () => {
		await Promise.all([
			import("@/features/auth/LoginForm"),
			import("@/features/auth/RegisterForm"),
		]);
	});

	beforeEach(() => {
		localStorage.clear();
		awakeBackend.mockClear();
		vi.mocked(leavePage).mockReset();
		vi.mocked(justLeftFor).mockReset().mockReturnValue(false);
		vi.stubGlobal("fetch", awakeBackend);
		useAuth.setState({ isLoggedIn: false, isLoading: false });
	});

	/** The form's button: the header has the same one. */
	async function signInWithDemo() {
		fireEvent.click(
			await within(await screen.findByRole("main")).findByRole("button", {
				name: LOGIN_TEXT.demo,
			}),
		);
	}

	it("a guest opens an article without signing in", async () => {
		renderAt("/news/a1");

		// The article page asks for the story; the sign-in page never shows
		await waitFor(() =>
			expect(
				awakeBackend.mock.calls.some(([input]) =>
					String(input).endsWith("/article/a1"),
				),
			).toBe(true),
		);
		expect(lastRouter?.state.location.pathname).toBe("/news/a1");
		expect(screen.queryByText(LOGIN_TEXT.continueNotice)).toBeNull();
	});

	it("a guest who clicks «Create your first ad» on /advertise lands on the form", async () => {
		renderAt("/advertise");

		const [cta] = await screen.findAllByRole("link", {
			name: ADVERTISE_TEXT.createAd,
		});
		fireEvent.click(cta);
		await signInWithDemo();

		await waitFor(() =>
			expect(lastRouter?.state.location.pathname).toBe("/ads/create"),
		);
	});

	it("Sign up keeps ?next=, and a new account lands on that page", async () => {
		renderAt("/login?next=%2Fstats");
		// The form's own link (the header has a «Sign up» too)
		const main = await screen.findByRole("main");
		fireEvent.click(within(main).getByRole("link", { name: /sign up/i }));

		expect(
			await screen.findByRole("heading", { name: /sign up/i }),
		).toBeInTheDocument();
		expect(lastRouter?.state.location.search).toBe("?next=%2Fstats");

		fireEvent.change(screen.getByLabelText(/email/i), {
			target: { value: "new@example.com" },
		});
		const password = screen.getByLabelText("Password", { selector: "input" });
		const confirm = screen.getByLabelText("Confirm password", {
			selector: "input",
		});
		fireEvent.change(password, { target: { value: "password-123" } });
		fireEvent.change(confirm, { target: { value: "password-123" } });
		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		expect(
			await screen.findByRole("heading", { name: "Stats page" }),
		).toBeInTheDocument();
		expect(lastRouter?.state.location.pathname).toBe("/stats");
	});

	it.each(["https://evil.example", "//evil.example", "javascript:alert(1)"])(
		"never leaves the site for next=%s",
		async (next) => {
			renderAt(`/login?next=${encodeURIComponent(next)}`);
			await signInWithDemo();

			await waitFor(() =>
				expect(lastRouter?.state.location.pathname).toBe("/"),
			);
			expect(leavePage).not.toHaveBeenCalled();
		},
	);

	it("a backend page (create line item) gets a full page load", async () => {
		renderAt("/login?next=%2Fcreate-lineitem");
		await signInWithDemo();

		await waitFor(() =>
			expect(leavePage).toHaveBeenCalledWith("/create-lineitem"),
		);
	});

	it("a backend page that bounced straight back is not opened again", async () => {
		vi.mocked(justLeftFor).mockReturnValueOnce(true);
		renderAt("/login?next=%2Fcreate-lineitem");
		await signInWithDemo();

		await waitFor(() => expect(lastRouter?.state.location.pathname).toBe("/"));
		expect(leavePage).not.toHaveBeenCalled();
	});

	it("a re-render after the trip has started does not cancel it", async () => {
		renderAt("/login?next=%2Fcreate-lineitem");
		await signInWithDemo();
		await waitFor(() => expect(leavePage).toHaveBeenCalledTimes(1));

		// The trip wrote its marker; a store update re-renders the guard before the unload
		vi.mocked(justLeftFor).mockReturnValue(true);
		act(() => useAuth.setState({ isLoading: false }));

		expect(lastRouter?.state.location.pathname).toBe("/login");
		expect(leavePage).toHaveBeenCalledTimes(1);
	});

	it("a signed-in user opening /login goes home", async () => {
		useAuth.setState({ isLoggedIn: true, isLoading: false });
		renderAt("/login");

		await waitFor(() => expect(lastRouter?.state.location.pathname).toBe("/"));
	});
});

describe("advertiser shell", () => {
	const slotsOnPage = () =>
		AD_SLOT_IDS.flatMap((id) => [...document.querySelectorAll(`[id="${id}"]`)]);

	const realHydrate = useAuth.getState().hydrate;

	beforeEach(() => {
		// The session is set by each test; a real check would update the store outside act()
		useAuth.setState({
			isLoggedIn: true,
			isLoading: false,
			hydrate: vi.fn(async () => true),
		});
	});

	afterEach(() => {
		// Unmount first: restoring the store under a mounted tree would re-run the session check
		cleanup();
		useAuth.setState({ hydrate: realHydrate });
	});

	it.each(["/stats", "/ads/create", "/ads/mine"])(
		"%s has the advertiser menu, the two house slots and no auction slot",
		async (path) => {
			renderAt(path);

			const nav = await screen.findByRole("navigation", {
				name: NAV_TEXT.advertiserNav,
			});
			expect(
				within(nav).getByRole("link", { name: NAV_TEXT.backToSite }),
			).toHaveAttribute("href", "/");
			expect(slotsOnPage()).toHaveLength(0);
			for (const id of HOUSE_SLOT_IDS) {
				expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
			}
			expect(screen.getAllByRole("main")).toHaveLength(1);
		},
	);

	it("Ad Demo shows its two preview slots, each id exactly once", async () => {
		renderAt("/ads/demo");

		await screen.findByRole("heading", { name: AD_DEMO_TEXT.title });
		for (const id of [TOP_SLOT_ID, RIGHT_SLOT_ID]) {
			expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
		}
		expect(slotsOnPage()).toHaveLength(2);
		// Its own preview slots are the auction's; house slots would be a second kind of ad
		for (const id of HOUSE_SLOT_IDS) {
			expect(document.getElementById(id)).toBeNull();
		}
	});

	/**
	 * Everything drawn beside each slot reads exactly «Advertisement»: no bidder name,
	 * not even a screen-reader-only one.
	 */
	function expectNeutralSlotLabels() {
		const slots = slotsOnPage();
		expect(slots.length).toBeGreaterThan(0);
		for (const slot of slots) {
			const beside = [...(slot.parentElement?.children ?? [])]
				.filter((el) => el !== slot)
				.map((el) => el.textContent)
				.join("");
			expect(beside).toBe("Advertisement");
		}
	}

	it("Ad Demo keeps the advertiser menu for a signed-in reader, also while the session is checked", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: true });
		renderAt("/ads/demo");
		await screen.findByRole("heading", { name: AD_DEMO_TEXT.title });
		const menu = () =>
			screen.queryByRole("navigation", { name: NAV_TEXT.advertiserNav });
		expect(menu()).not.toBeNull();
		act(() => useAuth.setState({ isLoggedIn: true, isLoading: false }));
		expect(menu()).not.toBeNull();
	});

	it("a guest opens Ad Demo: the public header, whose sign-in leads back here", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/ads/demo");

		await screen.findByRole("heading", { name: AD_DEMO_TEXT.title });
		expect(slotsOnPage()).toHaveLength(2);
		// The first one: jsdom counts the page's own <header> as a banner too
		const [banner] = screen.getAllByRole("banner");
		const nav = within(banner).getByRole("navigation", {
			name: NAV_TEXT.mainNav,
		});
		expect(
			within(nav)
				.getAllByRole("link")
				.map((link) => link.textContent),
		).toEqual([
			NAV_TEXT.news,
			NAV_TEXT.adDemo,
			NAV_TEXT.advertise,
			NAV_TEXT.about,
		]);
		expect(
			within(nav).getByRole("link", { name: NAV_TEXT.adDemo }),
		).toHaveAttribute("aria-current", "page");
		expect(within(banner).queryByText(NAV_TEXT.advertiserBadge)).toBeNull();
		expect(
			within(banner).getByRole("link", { name: NAV_TEXT.signIn }),
		).toHaveAttribute("href", "/login?next=%2Fads%2Fdemo");
	});

	it("Ad Demo slot labels name no bidder", async () => {
		renderAt("/ads/demo");

		await screen.findByRole("heading", { name: AD_DEMO_TEXT.title });
		expectNeutralSlotLabels();
	});

	it("reader slot labels name no bidder", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/");

		await screen.findByText("Loading news...");
		expectNeutralSlotLabels();
	});

	it("the reader shell keeps its ad slots", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/");

		await screen.findByText("Loading news...");
		expect(document.querySelectorAll(`[id="${TOP_SLOT_ID}"]`)).toHaveLength(1);
		expect(
			screen.getByRole("navigation", { name: NAV_TEXT.mainNav }),
		).toBeInTheDocument();
	});

	it("a guest on /stats sees the advertiser menu while the session is checked, then the sign-in page", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: true });
		renderAt("/stats");

		expect(
			await screen.findByRole("navigation", { name: NAV_TEXT.advertiserNav }),
		).toBeInTheDocument();
		expect(screen.getByText("Checking your session...")).toBeInTheDocument();

		act(() => useAuth.setState({ isLoading: false }));

		await waitFor(() =>
			expect(lastRouter?.state.location.pathname).toBe("/login"),
		);
		expect(lastRouter?.state.location.state).toMatchObject({
			from: { pathname: "/stats" },
		});
	});

	it("a guest on /ads/mine is sent to sign in and back there afterwards", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/ads/mine");
		await waitFor(() =>
			expect(lastRouter?.state.location.pathname).toBe("/login"),
		);
		expect(lastRouter?.state.location.state).toMatchObject({
			from: { pathname: "/ads/mine" },
		});
	});

	it("an expired session on /ads/mine: Sign in leads to the sign-in page, which brings the reader back", async () => {
		useAuth.setState({ isLoggedIn: true, isLoading: false, userId: "u1" });
		const expired = () => Promise.resolve(new Response("{}", { status: 401 }));
		vi.stubGlobal("fetch", vi.fn(expired));
		renderAt("/ads/mine");

		fireEvent.click(
			await screen.findByRole("button", { name: NAV_TEXT.signIn }),
		);
		await waitFor(() =>
			expect(lastRouter?.state.location.pathname).toBe("/login"),
		);
		expect(lastRouter?.state.location.state).toMatchObject({
			from: { pathname: "/ads/mine" },
		});
	});

	it("checks the session once while moving between the two shells", async () => {
		const hydrate = vi.fn(async () => true);
		useAuth.setState({ hydrate });
		renderAt("/");
		await screen.findByText("Loading news...");

		await act(() => lastRouter?.navigate("/stats"));
		await screen.findByRole("heading", { name: "Stats page" });
		await act(() => lastRouter?.navigate("/"));
		await screen.findByText("Loading news...");

		expect(hydrate).toHaveBeenCalledTimes(1);
	});
});

describe("ads after the first boot", () => {
	const initAds = vi.fn();

	beforeEach(() => {
		initAds.mockClear();
		Object.assign(window, { __ads: { initAds } });
		markAdsBooted();
	});

	afterEach(() => {
		resetAdsBootForTests();
		Reflect.deleteProperty(window, "__ads");
	});

	it("back from Ad Demo, the feed's new slots get an auction, with each id once at every step", async () => {
		useAuth.setState({ isLoggedIn: true, isLoading: false });
		renderAt("/");
		await screen.findByText("Loading news...");
		expect(initAds).toHaveBeenCalledTimes(1);
		expect(document.querySelectorAll(`[id="${TOP_SLOT_ID}"]`)).toHaveLength(1);

		await act(() => lastRouter?.navigate("/ads/demo"));
		await screen.findByRole("heading", { name: AD_DEMO_TEXT.title });
		expect(document.querySelectorAll(`[id="${TOP_SLOT_ID}"]`)).toHaveLength(1);

		await act(() => lastRouter?.navigate("/"));
		await screen.findByText("Loading news...");
		expect(document.querySelectorAll(`[id="${TOP_SLOT_ID}"]`)).toHaveLength(1);
		// Mount on /, then the return; Ad Demo starts its own auction through the module import
		expect(initAds).toHaveBeenCalledTimes(2);
	});

	it("signing in from /login (no slots) to the feed starts an auction for the feed's slots", async () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderAt("/login");
		await screen.findByRole("heading", { name: /sign in/i });
		expect(initAds).not.toHaveBeenCalled();

		act(() => useAuth.setState({ isLoggedIn: true }));

		await waitFor(() => expect(lastRouter?.state.location.pathname).toBe("/"));
		await waitFor(() => expect(initAds).toHaveBeenCalledTimes(1));
	});
});

/** Every media query matches: the widest layout, with both side ad columns. */
function stubDesktop() {
	vi.stubGlobal(
		"matchMedia",
		(query: string): MediaQueryList => ({
			matches: true,
			media: query,
			onchange: null,
			addListener() {},
			removeListener() {},
			addEventListener() {},
			removeEventListener() {},
			dispatchEvent: () => false,
		}),
	);
}

describe("form and private pages: two house slots, no auction (lecture 4: two slots on every page)", () => {
	const initAds = vi.fn();
	const auctionSlots = () =>
		AD_SLOT_IDS.flatMap((id) => [...document.querySelectorAll(`[id="${id}"]`)]);
	const bidRequests = () =>
		sleepingBackend.mock.calls.filter(([url]) =>
			String(url).startsWith("/api/bid?"),
		);

	beforeEach(() => {
		initAds.mockClear();
		Object.assign(window, { __ads: { initAds } });
		markAdsBooted();
		useAuth.setState({ isLoggedIn: false, isLoading: false });
	});

	afterEach(() => {
		resetAdsBootForTests();
		Reflect.deleteProperty(window, "__ads");
	});

	// The route picks the slots, not the address text: any case and a trailing slash match too
	it.each([
		["/login", LOGIN_TEXT.title],
		["/login/", LOGIN_TEXT.title],
		["/LOGIN", LOGIN_TEXT.title],
		["/register", REGISTER_TEXT.title],
		["/privacy", PRIVACY_TEXT.title],
		["/definitely-missing", NOT_FOUND_TEXT.title],
	])(
		"%s shows the two house slots in named landmarks and asks for no auction",
		async (path, title) => {
			renderAt(path);

			await screen.findByRole("heading", { level: 1, name: title });
			expect(
				screen
					.getByRole("complementary", { name: AD_REGION_TEXT.top })
					.querySelector(`[id="${HOUSE_SLOT_IDS[0]}"]`),
			).not.toBeNull();
			expect(
				screen
					.getByRole("complementary", { name: AD_REGION_TEXT.more })
					.querySelector(`[id="${HOUSE_SLOT_IDS[1]}"]`),
			).not.toBeNull();
			expect(auctionSlots()).toHaveLength(0);
			expect(initAds).not.toHaveBeenCalled();
			// The frame stays: the site header (its main menu), the one main, footer
			expect(
				screen.getByRole("navigation", { name: NAV_TEXT.mainNav }),
			).toBeInTheDocument();
			expect(screen.getAllByRole("main")).toHaveLength(1);
			expect(screen.getAllByRole("contentinfo")).toHaveLength(1);
		},
	);

	it("the house slots ask our own ad server without the session cookie, also signed in", async () => {
		useAuth.setState({
			isLoggedIn: true,
			isLoading: false,
			hydrate: vi.fn(async () => true),
		});
		renderAt("/stats");

		await screen.findByRole("heading", { name: "Stats page" });
		await waitFor(() => expect(bidRequests()).toHaveLength(2));
		for (const [, init] of bidRequests()) {
			expect(init?.credentials).toBe("omit");
		}
		cleanup();
	});
});

describe("every page shows at least two ad slots (lecture 4)", () => {
	const adSlots = () =>
		[...AD_SLOT_IDS, ...HOUSE_SLOT_IDS].flatMap((id) => [
			...document.querySelectorAll(`[id="${id}"]`),
		]);
	const realHydrate = useAuth.getState().hydrate;

	afterEach(() => {
		cleanup();
		useAuth.setState({ hydrate: realHydrate });
	});

	// Home's second slot sits in the loaded feed: the feed's own tests cover it
	it.each([
		["/news/e2e-1", false],
		["/login", false],
		["/register", false],
		["/advertise", false],
		["/about", false],
		["/privacy", false],
		["/definitely-missing", false],
		["/stats", true],
		["/ads/create", true],
		["/ads/mine", true],
		["/ads/demo", true],
		["/ads/demo", false],
	])("%s (signed in: %s)", async (path, signedIn) => {
		useAuth.setState({
			isLoggedIn: signedIn,
			isLoading: false,
			hydrate: vi.fn(async () => signedIn),
		});
		renderAt(path);

		await screen.findByRole("main");
		await waitFor(() => expect(adSlots().length).toBeGreaterThanOrEqual(2));
	});
});

describe("About and Advertise run the auction (lecture 4: two slots on every page)", () => {
	const initAds = vi.fn();

	beforeEach(() => {
		initAds.mockClear();
		Object.assign(window, { __ads: { initAds } });
		markAdsBooted();
		useAuth.setState({ isLoggedIn: false, isLoading: false });
	});

	afterEach(() => {
		resetAdsBootForTests();
		Reflect.deleteProperty(window, "__ads");
	});

	it.each([
		["/advertise", ADVERTISE_TEXT.title],
		["/about", ABOUT_TEXT.title],
	])(
		"%s has the top banner and the slot under the page, and asks for an auction",
		async (path, title) => {
			renderAt(path);

			await screen.findByRole("heading", { level: 1, name: title });
			expect(
				screen.getByRole("complementary", { name: AD_REGION_TEXT.top }),
			).toBeInTheDocument();
			for (const id of [TOP_SLOT_ID, INLINE_SLOT_ID]) {
				expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
			}
			expect(initAds).toHaveBeenCalledTimes(1);
		},
	);

	it("at desktop width /advertise has the side ad, like the feed", async () => {
		stubDesktop();
		renderAt("/advertise");
		await screen.findByRole("heading", {
			level: 1,
			name: ADVERTISE_TEXT.title,
		});
		expect(
			screen.getByRole("complementary", { name: AD_REGION_TEXT.more }),
		).toBeInTheDocument();
		expect(screen.getByRole("main").parentElement).toHaveClass("grid");
	});

	it("/advertise → / → /advertise: the shell stays and each page asks once", async () => {
		renderAt("/advertise");
		await screen.findByRole("heading", {
			level: 1,
			name: ADVERTISE_TEXT.title,
		});
		const mainNav = screen.getByRole("navigation", { name: NAV_TEXT.mainNav });
		expect(initAds).toHaveBeenCalledTimes(1);

		await act(() => lastRouter?.navigate("/"));
		await screen.findByText("Loading news...");
		expect(initAds).toHaveBeenCalledTimes(2);

		await act(() => lastRouter?.navigate("/advertise"));
		await screen.findByRole("heading", {
			level: 1,
			name: ADVERTISE_TEXT.title,
		});
		expect(initAds).toHaveBeenCalledTimes(3);
		expect(document.querySelectorAll(`[id="${TOP_SLOT_ID}"]`)).toHaveLength(1);
		// Same layout component at the same place: React keeps the shell, so the header is not rebuilt
		expect(screen.getByRole("navigation", { name: NAV_TEXT.mainNav })).toBe(
			mainNav,
		);
	});
});

describe("signing out from a signed-in-only page", () => {
	const backend = vi.fn((input: RequestInfo | URL) => {
		const url = String(input);
		if (url.endsWith("/auth/logout")) {
			return Promise.resolve(new Response(JSON.stringify({ ok: true })));
		}
		return new Promise<Response>(() => {});
	});

	beforeEach(() => {
		backend.mockClear();
		vi.stubGlobal("fetch", backend);
		useAuth.setState({ isLoggedIn: true, isLoading: false });
	});

	it("lands on the news and never passes through /login", async () => {
		renderAt("/stats");
		await screen.findByRole("heading", { name: "Stats page" });
		const visited: string[] = [];
		const stop = lastRouter?.subscribe((state) => {
			visited.push(state.location.pathname);
		});

		fireEvent.click(screen.getByRole("button", { name: NAV_TEXT.signOut }));

		await waitFor(() => expect(lastRouter?.state.location.pathname).toBe("/"));
		await waitFor(() => expect(useAuth.getState().isLoggedIn).toBe(false));
		// Let any redirect a guard would schedule run before checking where we are
		await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
		stop?.();
		expect(visited).not.toContain("/login");
		expect(lastRouter?.state.location.pathname).toBe("/");
	});
});
