import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import {
	createMemoryRouter,
	Link,
	MemoryRouter,
	RouterProvider,
} from "react-router-dom";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { AUTH_ERROR_TEXT, AuthRequestError, apiDemoLogin } from "@/lib/auth";
import { reportError } from "@/reporting/errors";
import { PATHS } from "@/routes/paths";
import { useAuth } from "@/store/auth";
import Header from "./Header";
import { BRAND_NAME } from "./Logo";
import { NAV_TEXT } from "./nav/navText";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

vi.mock("@/lib/auth", async () => ({
	...(await vi.importActual<object>("@/lib/auth")),
	apiDemoLogin: vi.fn(),
}));

vi.mock("virtual:ads-config", async () => ({
	...(await vi.importActual<object>("@/test/mocks/virtual-ads-config")),
	ENABLE_REPORTING: true,
}));

/** Past the scheduler's 5 ms slice: each clock read makes it yield after the current task. */
const PAST_SCHEDULER_SLICE_MS = 6;

type Entry = string | { pathname: string; search?: string; state?: unknown };

function renderHeaderAt(path: Entry, header = <Header />) {
	const router = createMemoryRouter(
		[
			{
				path: "*",
				element: (
					<>
						{header}
						<Link to="/elsewhere">Outside link</Link>
					</>
				),
			},
		],
		{ initialEntries: [path] },
	);
	render(<RouterProvider router={router} />);
	return router;
}

function openMenu() {
	const button = screen.getByRole("button", { name: NAV_TEXT.menu });
	fireEvent.click(button);
	return button;
}

const realAuth = useAuth.getState();

beforeEach(() => {
	// Tests below replace the sign-out actions; every test starts from the real ones
	useAuth.setState({
		isLoggedIn: true,
		isLoading: false,
		logoutPending: false,
		logoutFailed: false,
		logout: realAuth.logout,
		completeLogout: realAuth.completeLogout,
		clearLogoutError: realAuth.clearLogoutError,
		hydrate: realAuth.hydrate,
	});
});

describe("Header navigation", () => {
	it("the Stats link is reachable with the keyboard on any page", () => {
		renderHeaderAt("/");

		const stats = screen.getAllByRole("link", { name: /stats/i })[0];
		expect(stats).not.toHaveAttribute("tabindex", "-1");
	});

	it("marks only the current page", () => {
		renderHeaderAt("/ads/demo");

		const nav = screen.getByRole("navigation", { name: NAV_TEXT.mainNav });
		expect(within(nav).getByRole("link", { name: /ad demo/i })).toHaveAttribute(
			"aria-current",
			"page",
		);
		expect(
			within(nav).getByRole("link", { name: /stats/i }),
		).not.toHaveAttribute("aria-current");
	});

	it("offers a guest the auction right after the news, in the bar and in the phone menu", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderHeaderAt("/");
		openMenu();
		const links = (name: string) =>
			within(screen.getByRole("navigation", { name }))
				.getAllByRole("link")
				.map((link) => [link.textContent, link.getAttribute("href")]);

		const pages = [
			[NAV_TEXT.news, "/"],
			[NAV_TEXT.adDemo, "/ads/demo"],
			[NAV_TEXT.advertise, "/advertise"],
			[NAV_TEXT.about, "/about"],
		];
		expect(links(NAV_TEXT.mainNav)).toEqual(pages);
		expect(links(NAV_TEXT.mobileNav).slice(0, pages.length)).toEqual(pages);
	});

	it("is the page's only banner landmark", () => {
		renderHeaderAt("/");
		expect(screen.getAllByRole("banner")).toHaveLength(1);
	});

	it("shows a guest News in the nav and Sign in / Sign up beside it", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderHeaderAt("/");

		const nav = screen.getByRole("navigation", { name: NAV_TEXT.mainNav });
		expect(
			within(nav).getByRole("link", { name: NAV_TEXT.news }),
		).toHaveAttribute("aria-current", "page");
		expect(within(nav).queryByRole("link", { name: /stats/i })).toBeNull();
		const banner = screen.getByRole("banner");
		expect(
			within(banner).getByRole("link", { name: /sign in/i }),
		).toHaveAttribute("href", "/login");
		expect(
			within(banner).getByRole("link", { name: /sign up/i }),
		).toBeVisible();
	});

	it.each([
		["/login", NAV_TEXT.signIn, "/register", NAV_TEXT.signUp],
		["/register", NAV_TEXT.signUp, "/login", NAV_TEXT.signIn],
	])(
		"keeps Sign in / Sign up on %s with ?next= and marks the open page",
		(pathname, current, otherPath, other) => {
			useAuth.setState({ isLoggedIn: false, isLoading: false });
			renderHeaderAt(`${pathname}?next=%2Fstats&utm=x`);
			const banner = screen.getByRole("banner");
			const here = within(banner).getByRole("link", {
				name: current,
			});
			const there = within(banner).getByRole("link", {
				name: other,
			});
			expect(here).toHaveAttribute("aria-current", "page");
			expect(here).toHaveAttribute("href", `${pathname}?next=%2Fstats`);
			expect(there).not.toHaveAttribute("aria-current");
			expect(there).toHaveAttribute("href", `${otherPath}?next=%2Fstats`);
		},
	);

	it("does not pass an unsafe next on from the auth pages", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderHeaderAt("/register?next=%2F%2Fevil.example&x=1");
		const banner = screen.getByRole("banner");
		expect(
			within(banner).getByRole("link", { name: NAV_TEXT.signIn }),
		).toHaveAttribute("href", "/login");
	});

	it("passes the saved page on when switching from Sign in to Sign up", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		const saved = { from: { pathname: "/stats" } };
		const router = renderHeaderAt({ pathname: "/login", state: saved });
		const banner = screen.getByRole("banner");
		fireEvent.click(
			within(banner).getByRole("link", { name: NAV_TEXT.signUp }),
		);
		expect(router.state.location.pathname).toBe("/register");
		expect(router.state.location.state).toEqual(saved);
	});

	it("shows the same links in the phone menu on the auth pages", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderHeaderAt("/register?next=%2Fstats");
		openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });
		expect(
			within(menu).getByRole("link", { name: NAV_TEXT.signIn }),
		).toHaveAttribute("href", "/login?next=%2Fstats");
		expect(
			within(menu).getByRole("link", { name: NAV_TEXT.signUp }),
		).toHaveAttribute("aria-current", "page");
	});

	it("does not carry another page's query or state into Sign in / Sign up", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		const router = renderHeaderAt({
			pathname: "/news/42",
			search: "?next=%2Fstats",
			state: { from: { pathname: "/stats" } },
		});
		const banner = screen.getByRole("banner");
		const signIn = within(banner).getByRole("link", {
			name: NAV_TEXT.signIn,
		});
		expect(signIn).toHaveAttribute("href", "/login");
		expect(signIn).not.toHaveAttribute("aria-current");
		fireEvent.click(signIn);
		// The router stores "no state" as null
		expect(router.state.location.state).toBeNull();
	});

	it("on an advertiser page Sign in / Sign up lead back to it, in the bar and in the phone menu", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderHeaderAt(
			"/ads/mine?day=1",
			<Header variant="advertiser" returnHere />,
		);
		openMenu();
		const places = screen.getAllByTestId("header-actions");
		expect(places).toHaveLength(2);
		const next = "?next=%2Fads%2Fmine%3Fday%3D1";
		for (const place of places) {
			const link = (name: string) => within(place).getByRole("link", { name });
			expect(link(NAV_TEXT.signIn)).toHaveAttribute("href", `/login${next}`);
			expect(link(NAV_TEXT.signUp)).toHaveAttribute("href", `/register${next}`);
		}
	});

	it("gives signed-in readers a way back to the news", () => {
		renderHeaderAt("/news/42");
		const nav = screen.getByRole("navigation", { name: NAV_TEXT.mainNav });
		expect(
			within(nav).getByRole("link", { name: NAV_TEXT.news }),
		).toHaveAttribute("aria-current", "page");
	});

	it.each([
		["a guest", false],
		["a signed-in reader", true],
	])(
		"gives %s the Advertise page in the nav and in the phone menu",
		(_who, isLoggedIn) => {
			useAuth.setState({ isLoggedIn, isLoading: false });
			renderHeaderAt("/advertise");

			const nav = screen.getByRole("navigation", { name: NAV_TEXT.mainNav });
			const advertise = within(nav).getByRole("link", {
				name: NAV_TEXT.advertise,
			});
			expect(advertise).toHaveAttribute("href", "/advertise");
			expect(advertise).toHaveAttribute("aria-current", "page");
			expect(
				within(nav).getByRole("link", { name: NAV_TEXT.news }),
			).not.toHaveAttribute("aria-current");

			openMenu();
			const panel = screen.getByRole("navigation", {
				name: NAV_TEXT.mobileNav,
			});
			expect(
				within(panel).getByRole("link", { name: NAV_TEXT.advertise }),
			).toHaveAttribute("href", "/advertise");
		},
	);

	it("keeps the advertiser shell's menu to its own tools", () => {
		render(
			<MemoryRouter initialEntries={["/stats"]}>
				<Header variant="advertiser" />
			</MemoryRouter>,
		);
		const nav = screen.getByRole("navigation", {
			name: NAV_TEXT.advertiserNav,
		});
		openMenu();
		const phone = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });
		for (const menu of [nav, phone]) {
			for (const name of [NAV_TEXT.advertise, NAV_TEXT.about]) {
				expect(within(menu).queryByRole("link", { name })).toBeNull();
			}
		}
	});

	it("lists My ads right after Create ad in the advertiser bar and the phone menu, marked on /ads/mine", () => {
		useAuth.setState({ isLoggedIn: true, isLoading: false });
		render(
			<MemoryRouter initialEntries={[PATHS.myAds]}>
				<Header variant="advertiser" />
			</MemoryRouter>,
		);
		const nav = screen.getByRole("navigation", {
			name: NAV_TEXT.advertiserNav,
		});
		const labels = within(nav)
			.getAllByRole("link")
			.map((link) => link.textContent);
		expect(labels.indexOf(NAV_TEXT.myAds)).toBe(
			labels.indexOf(NAV_TEXT.createAd) + 1,
		);
		const myAds = within(nav).getByRole("link", { name: NAV_TEXT.myAds });
		expect(myAds).toHaveAttribute("href", PATHS.myAds);
		expect(myAds).toHaveAttribute("aria-current", "page");
		expect(
			within(nav).getByRole("link", { name: NAV_TEXT.createAd }),
		).not.toHaveAttribute("aria-current");

		openMenu();
		const phone = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });
		expect(
			within(phone).getByRole("link", { name: NAV_TEXT.myAds }),
		).toHaveAttribute("aria-current", "page");
	});

	it("shows the AdTell brand", () => {
		renderHeaderAt("/");
		expect(screen.getByRole("link", { name: BRAND_NAME })).toHaveAttribute(
			"href",
			"/",
		);
	});
});

describe("Header mobile menu", () => {
	it("opens and closes with the menu button", () => {
		renderHeaderAt("/");
		const button = openMenu();

		expect(button).toHaveAttribute("aria-expanded", "true");
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });
		expect(button).toHaveAttribute("aria-controls", menu.id);
		expect(
			within(menu).getByRole("link", { name: /create ad/i }),
		).toBeVisible();
		expect(
			within(menu).getByRole("button", { name: NAV_TEXT.signOut }),
		).toBeVisible();

		fireEvent.click(screen.getByRole("button", { name: NAV_TEXT.menu }));
		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
	});

	it("Escape closes the menu and returns focus to the button", () => {
		renderHeaderAt("/");
		openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });

		fireEvent.keyDown(within(menu).getByRole("link", { name: /stats/i }), {
			key: "Escape",
		});

		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
		expect(screen.getByRole("button", { name: NAV_TEXT.menu })).toHaveFocus();
	});

	it("closes after choosing a page", () => {
		const router = renderHeaderAt("/");
		openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });

		fireEvent.click(within(menu).getByRole("link", { name: /ad demo/i }));

		expect(router.state.location.pathname).toBe("/ads/demo");
		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
	});

	it("closes on any route change, e.g. a link outside the menu", () => {
		renderHeaderAt("/");
		openMenu();

		fireEvent.click(screen.getByRole("link", { name: "Outside link" }));

		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
	});

	it("closes on a click outside the menu", () => {
		renderHeaderAt("/");
		openMenu();

		fireEvent.pointerDown(document.body);

		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
	});

	it("Back to the page it was opened on does not reopen it", async () => {
		const router = renderHeaderAt("/");
		openMenu();

		fireEvent.click(screen.getByRole("link", { name: "Outside link" }));
		await act(() => router.navigate(-1));

		expect(router.state.location.pathname).toBe("/");
		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
	});

	it("a query change closes it too", async () => {
		const router = renderHeaderAt("/");
		openMenu();

		await act(() => router.navigate("/?page=2"));

		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
	});

	it("points aria-controls at the panel only while it exists", () => {
		renderHeaderAt("/");
		const button = screen.getByRole("button", { name: NAV_TEXT.menu });
		expect(button).not.toHaveAttribute("aria-controls");
	});

	it("gives a guest Sign in and Sign up in the menu", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderHeaderAt("/");
		openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });

		expect(within(menu).getByRole("link", { name: /sign in/i })).toBeVisible();
		expect(within(menu).getByRole("link", { name: /sign up/i })).toBeVisible();
		expect(
			within(menu).queryByRole("button", { name: NAV_TEXT.signOut }),
		).toBeNull();
	});

	it("after choosing an item, focus is on the menu button, not lost", () => {
		renderHeaderAt("/");
		const button = openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });

		fireEvent.click(within(menu).getByRole("link", { name: /create ad/i }));

		expect(button).toHaveFocus();
		expect(button).toHaveAttribute("aria-expanded", "false");
	});

	it("Sign out from the menu closes it, signs out and keeps focus on the button", async () => {
		const logout = vi.fn(async () => true);
		useAuth.setState({ logout });
		const router = renderHeaderAt("/stats");
		const button = openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });

		fireEvent.click(
			within(menu).getByRole("button", { name: NAV_TEXT.signOut }),
		);

		expect(logout).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(router.state.location.pathname).toBe("/"));
		expect(useAuth.getState().isLoggedIn).toBe(false);
		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
		expect(button).toHaveFocus();
	});

	it("shows the menu at once while the session check runs; only the sign-in area waits", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: true });
		renderHeaderAt("/");

		const nav = screen.getByRole("navigation", { name: NAV_TEXT.mainNav });
		expect(
			within(nav).getByRole("link", { name: NAV_TEXT.news }),
		).toBeVisible();
		expect(screen.getAllByTestId("auth-placeholder").length).toBeGreaterThan(0);
		expect(screen.queryByRole("link", { name: NAV_TEXT.signIn })).toBeNull();

		openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });
		expect(
			within(menu).getByRole("link", { name: NAV_TEXT.news }),
		).toBeVisible();
	});

	it("the session placeholder has the Sign out button's content, hidden, and is no button (AFE-R72)", () => {
		useAuth.setState({ isLoggedIn: true, isLoading: true });
		renderHeaderAt("/");
		openMenu();

		// One in the bar, one in the open menu
		const placeholders = screen.getAllByTestId("auth-placeholder");
		expect(placeholders).toHaveLength(2);
		for (const placeholder of placeholders) {
			expect(placeholder).toHaveAttribute("aria-hidden", "true");
			// Same words and icon as the button, so it is just as wide
			expect(placeholder).toHaveTextContent(NAV_TEXT.signOut);
			expect(placeholder.querySelector("svg")).not.toBeNull();
		}
		expect(screen.queryByRole("button", { name: NAV_TEXT.signOut })).toBeNull();
	});

	describe("the signed-in links while the session is checked", () => {
		/** The menu's tool links once signed in: what the placeholders stand for. */
		function signedInToolLinks(): HTMLElement[] {
			useAuth.setState({ isLoggedIn: true, isLoading: false });
			const { unmount } = render(
				<MemoryRouter initialEntries={["/"]}>
					<Header />
				</MemoryRouter>,
			);
			openMenu();
			const menu = screen.getByRole("navigation", {
				name: NAV_TEXT.mobileNav,
			});
			const readyNames = new Set<string>([
				NAV_TEXT.news,
				NAV_TEXT.advertise,
				NAV_TEXT.about,
			]);
			const tools = within(menu)
				.getAllByRole("link")
				.filter((link) => !readyNames.has(link.textContent ?? ""));
			unmount();
			return tools;
		}

		function checking() {
			useAuth.setState({ isLoggedIn: false, isLoading: true });
		}

		it("the open menu keeps a place for each signed-in link, hidden and not a link", () => {
			const tools = signedInToolLinks();
			expect(tools.length).toBeGreaterThan(0);

			checking();
			renderHeaderAt("/");
			openMenu();
			const menu = screen.getByRole("navigation", {
				name: NAV_TEXT.mobileNav,
			});
			const placeholders = within(menu).getAllByTestId("nav-placeholder");
			// Same count and words as the links they stand for, in the same order
			expect(placeholders.map((p) => p.textContent)).toEqual(
				tools.map((link) => link.textContent),
			);
			for (const placeholder of placeholders) {
				expect(placeholder).toHaveAttribute("aria-hidden", "true");
				expect(placeholder.tagName).not.toBe("A");
				expect(placeholder).not.toHaveAttribute("tabindex");
				expect(placeholder.querySelector("a, button, [tabindex]")).toBeNull();
			}
			// Only the links that are the same for everybody are links, each once
			expect(
				within(menu)
					.getAllByRole("link")
					.map((link) => link.textContent),
			).toEqual([NAV_TEXT.news, NAV_TEXT.advertise, NAV_TEXT.about]);
		});

		it("the bar gets no placeholders: nothing moves down there", () => {
			checking();
			renderHeaderAt("/");
			const bar = screen.getByRole("navigation", { name: NAV_TEXT.mainNav });
			expect(within(bar).queryAllByTestId("nav-placeholder")).toHaveLength(0);
		});

		it("the real links take the placeholders' places when the check says signed in", () => {
			checking();
			renderHeaderAt("/");
			openMenu();
			act(() => {
				useAuth.setState({ isLoggedIn: true, isLoading: false });
			});
			const menu = screen.getByRole("navigation", {
				name: NAV_TEXT.mobileNav,
			});
			expect(within(menu).queryAllByTestId("nav-placeholder")).toHaveLength(0);
			expect(
				within(menu).getByRole("link", { name: NAV_TEXT.stats }),
			).toBeVisible();
		});

		it("the placeholders go when the check says signed out", () => {
			checking();
			renderHeaderAt("/");
			openMenu();
			act(() => {
				useAuth.setState({ isLoggedIn: false, isLoading: false });
			});
			const menu = screen.getByRole("navigation", {
				name: NAV_TEXT.mobileNav,
			});
			expect(within(menu).queryAllByTestId("nav-placeholder")).toHaveLength(0);
			expect(
				within(menu).queryByRole("link", { name: NAV_TEXT.stats }),
			).toBeNull();
			expect(
				within(menu).getByRole("link", { name: NAV_TEXT.signIn }),
			).toBeVisible();
		});

		it("already signed in while loading: the real links, no placeholders", () => {
			useAuth.setState({ isLoggedIn: true, isLoading: true });
			renderHeaderAt("/");
			openMenu();
			const menu = screen.getByRole("navigation", {
				name: NAV_TEXT.mobileNav,
			});
			expect(within(menu).queryAllByTestId("nav-placeholder")).toHaveLength(0);
			expect(
				within(menu).getByRole("link", { name: NAV_TEXT.stats }),
			).toBeVisible();
		});

		it("a guest never sees placeholders", () => {
			useAuth.setState({ isLoggedIn: false, isLoading: false });
			renderHeaderAt("/");
			openMenu();
			expect(screen.queryAllByTestId("nav-placeholder")).toHaveLength(0);
		});

		it("the advertiser shell shows its tools during the check, no placeholders", () => {
			checking();
			render(
				<MemoryRouter initialEntries={[PATHS.myAds]}>
					<Header variant="advertiser" />
				</MemoryRouter>,
			);
			openMenu();
			const menu = screen.getByRole("navigation", {
				name: NAV_TEXT.mobileNav,
			});
			expect(within(menu).queryAllByTestId("nav-placeholder")).toHaveLength(0);
			expect(
				within(menu).getByRole("link", { name: NAV_TEXT.stats }),
			).toBeVisible();
		});

		it("a route change during the check closes the menu; reopened, the places are back", () => {
			checking();
			const router = renderHeaderAt("/");
			openMenu();
			act(() => {
				void router.navigate("/elsewhere");
			});
			expect(
				screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
			).toBeNull();
			openMenu();
			const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });
			expect(
				within(menu).getAllByTestId("nav-placeholder").length,
			).toBeGreaterThan(0);
		});
	});

	it("says Sign out, not Logout", () => {
		renderHeaderAt("/");
		expect(
			screen.getAllByRole("button", { name: NAV_TEXT.signOut }).length,
		).toBeGreaterThan(0);
		expect(screen.queryByText(/log ?out/i)).toBeNull();
	});

	it("the menu button keeps one name; aria-expanded tells the state", () => {
		renderHeaderAt("/");
		const button = openMenu();
		expect(button).toHaveAccessibleName(NAV_TEXT.menu);
		expect(button).toHaveAttribute("aria-expanded", "true");
	});

	it("the panel can scroll on a short screen", () => {
		renderHeaderAt("/");
		openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });
		expect(menu.className).toContain("overflow-y-auto");
	});
});

describe("sign-out that does not reach the server", () => {
	function desktopSignOut() {
		const nav = screen.getAllByRole("button", { name: NAV_TEXT.signOut })[0];
		if (!nav) throw new Error("no Sign out button");
		fireEvent.click(nav);
	}

	it("keeps the reader signed in on the same page and says so", async () => {
		const logout = vi.fn(async () => {
			useAuth.setState({ logoutFailed: true });
			return false;
		});
		useAuth.setState({ logout });
		const router = renderHeaderAt("/stats");

		desktopSignOut();

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent(NAV_TEXT.signOutFailed);
		expect(router.state.location.pathname).toBe("/stats");
		expect(useAuth.getState().isLoggedIn).toBe(true);
		expect(
			screen.getAllByRole("button", { name: NAV_TEXT.signOut }).length,
		).toBeGreaterThan(0);
	});

	it("«Try again» that works hides the message and goes home", async () => {
		let attempt = 0;
		const logout = vi.fn(async () => {
			attempt += 1;
			const ok = attempt > 1;
			useAuth.setState({ logoutFailed: !ok });
			return ok;
		});
		useAuth.setState({ logout });
		const router = renderHeaderAt("/stats");

		desktopSignOut();
		const alert = await screen.findByRole("alert");
		fireEvent.click(
			within(alert).getByRole("button", { name: NAV_TEXT.tryAgain }),
		);

		await waitFor(() => expect(router.state.location.pathname).toBe("/"));
		expect(screen.queryByRole("alert")).toBeNull();
		expect(useAuth.getState().isLoggedIn).toBe(false);
	});

	it("a navigation that fails after a good sign-out still shows the reader signed out", async () => {
		useAuth.setState({ logout: vi.fn(async () => true) });
		const router = renderHeaderAt("/stats");
		const failure = new Error("navigation blocked");
		router.navigate = vi.fn(() => Promise.reject(failure));
		desktopSignOut();

		await waitFor(() => expect(useAuth.getState().isLoggedIn).toBe(false));
		expect(reportError).toHaveBeenCalledWith(failure, {
			where: "logout:navigate",
		});
	});

	it("while the request runs the button says so and cannot be pressed again", () => {
		useAuth.setState({ logoutPending: true });
		renderHeaderAt("/");

		const pending = screen.getAllByRole("button", {
			name: NAV_TEXT.signingOut,
		});
		expect(pending.length).toBeGreaterThan(0);
		for (const button of pending) expect(button).toBeDisabled();
	});

	it("going to another page hides the message", async () => {
		const router = renderHeaderAt("/stats");
		act(() => useAuth.setState({ logoutFailed: true }));
		expect(screen.getByRole("alert")).toHaveTextContent(NAV_TEXT.signOutFailed);

		await act(() => router.navigate("/ads/demo"));

		expect(screen.queryByRole("alert")).toBeNull();
	});
});

describe("«Try the demo account» in the header", () => {
	const hydrate = vi.fn<() => Promise<boolean>>();
	const demoButtons = () =>
		screen.getAllByRole("button", { name: NAV_TEXT.tryDemo });

	beforeEach(() => {
		vi.mocked(apiDemoLogin).mockReset().mockResolvedValue(undefined);
		hydrate.mockReset().mockResolvedValue(true);
		useAuth.setState({ isLoggedIn: false, isLoading: false, hydrate });
	});

	it("is the guest's one filled action, after Sign up and Sign in", () => {
		renderHeaderAt("/");
		const banner = screen.getByRole("banner");
		const labels: string[] = [
			NAV_TEXT.signUp,
			NAV_TEXT.signIn,
			NAV_TEXT.tryDemo,
		];
		const [signUp, signIn, demo] = [
			...banner.querySelectorAll<HTMLElement>("a, button"),
		].filter((el) => labels.includes(el.textContent ?? ""));

		expect(signUp).toHaveTextContent(NAV_TEXT.signUp);
		expect(signIn).toHaveTextContent(NAV_TEXT.signIn);
		expect(demo).toHaveTextContent(NAV_TEXT.tryDemo);
		expect(demo).toHaveClass("bg-accent-solid");
		expect(signIn).not.toHaveClass("bg-accent-solid");
		expect(signIn).toHaveClass("border");
	});

	it.each(["/login", "/register"])(
		"is not in the header on %s, where the form has the same button",
		(path) => {
			renderHeaderAt(path);
			const banner = screen.getByRole("banner");
			expect(
				within(banner).queryByRole("button", { name: NAV_TEXT.tryDemo }),
			).toBeNull();
			expect(
				within(banner).getByRole("link", { name: NAV_TEXT.signIn }),
			).toBeTruthy();
			openMenu();
			expect(
				within(
					screen.getByRole("navigation", { name: NAV_TEXT.mobileNav }),
				).queryByRole("button", { name: NAV_TEXT.tryDemo }),
			).toBeNull();
		},
	);

	it("is not shown to a signed-in reader", () => {
		useAuth.setState({ isLoggedIn: true });
		renderHeaderAt("/");
		expect(screen.queryByRole("button", { name: NAV_TEXT.tryDemo })).toBeNull();
	});

	it("signs in once and refreshes the session, on the same page", async () => {
		const router = renderHeaderAt("/news/a1");
		const [button] = demoButtons();
		fireEvent.click(button as HTMLElement);
		fireEvent.click(button as HTMLElement);

		await waitFor(() => expect(hydrate).toHaveBeenCalledTimes(1));
		expect(apiDemoLogin).toHaveBeenCalledTimes(1);
		expect(router.state.location.pathname).toBe("/news/a1");
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("while it runs, the bar and the menu button both wait", async () => {
		vi.mocked(apiDemoLogin).mockReturnValue(new Promise(() => {}));
		renderHeaderAt("/");
		fireEvent.click(demoButtons()[0] as HTMLElement);
		openMenu();

		const waiting = await screen.findAllByRole("button", {
			name: NAV_TEXT.pending,
		});
		expect(waiting).toHaveLength(2);
		for (const button of waiting) {
			expect(button).toHaveAttribute("aria-disabled", "true");
			fireEvent.click(button);
		}
		expect(apiDemoLogin).toHaveBeenCalledTimes(1);
	});

	it("waits without becoming disabled, so keyboard focus stays on it through an error", async () => {
		let fail: (reason: unknown) => void = () => {};
		vi.mocked(apiDemoLogin).mockReturnValue(
			new Promise((_, reject) => {
				fail = reject;
			}),
		);
		renderHeaderAt("/");
		const status = screen.getByRole("status");
		expect(status).toBeEmptyDOMElement();
		const [button] = demoButtons();
		(button as HTMLElement).focus();
		fireEvent.click(button as HTMLElement);

		// While it runs: marked as waiting, still focusable, and the wait is announced
		await waitFor(() =>
			expect(button).toHaveAttribute("aria-disabled", "true"),
		);
		expect(button).not.toBeDisabled();
		expect(button).toHaveFocus();
		// jsdom has no hover: this only guards that the hover colour is locked while waiting
		expect(button).toHaveClass("aria-disabled:hover:bg-accent-solid");
		expect(status).toHaveTextContent(NAV_TEXT.pending);

		await act(async () => fail(new AuthRequestError(429)));
		await screen.findByRole("alert");
		expect(status).toBeEmptyDOMElement();
		expect(button).toHaveFocus();
		expect(button).not.toHaveAttribute("aria-disabled");
	});

	it.each([
		[404, AUTH_ERROR_TEXT.demoUnavailable],
		[429, AUTH_ERROR_TEXT.busy],
		[500, AUTH_ERROR_TEXT.failed],
	])("a %i shows one message under the bar", async (status, text) => {
		vi.mocked(apiDemoLogin).mockRejectedValue(new AuthRequestError(status));
		renderHeaderAt("/");
		fireEvent.click(demoButtons()[0] as HTMLElement);

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent(text);
		expect(screen.getAllByRole("alert")).toHaveLength(1);
		expect(demoButtons()[0]).toBeEnabled();
	});

	it("an unconfirmed session says so", async () => {
		hydrate.mockResolvedValue(false);
		renderHeaderAt("/");
		fireEvent.click(demoButtons()[0] as HTMLElement);

		expect(await screen.findByRole("alert")).toHaveTextContent(
			AUTH_ERROR_TEXT.sessionUnconfirmed,
		);
	});

	it("«Try again» in the message tries the demo again", async () => {
		vi.mocked(apiDemoLogin).mockRejectedValueOnce(new AuthRequestError(500));
		renderHeaderAt("/");
		fireEvent.click(demoButtons()[0] as HTMLElement);
		const alert = await screen.findByRole("alert");

		fireEvent.click(
			within(alert).getByRole("button", { name: NAV_TEXT.tryAgain }),
		);

		await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
		expect(apiDemoLogin).toHaveBeenCalledTimes(2);
	});

	it("going to another page hides the message", async () => {
		vi.mocked(apiDemoLogin).mockRejectedValue(new AuthRequestError(429));
		const router = renderHeaderAt("/");
		fireEvent.click(demoButtons()[0] as HTMLElement);
		await screen.findByRole("alert");

		await act(() => router.navigate("/advertise"));

		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("from the phone menu: closes it and keeps focus on the menu button", async () => {
		renderHeaderAt("/");
		const menuButton = openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });

		fireEvent.click(
			within(menu).getByRole("button", { name: NAV_TEXT.tryDemo }),
		);

		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
		expect(menuButton).toHaveFocus();
		await waitFor(() => expect(apiDemoLogin).toHaveBeenCalledTimes(1));
	});

	describe("focus after signing in", () => {
		const signInForReal = () =>
			hydrate.mockImplementation(async () => {
				useAuth.setState({ isLoggedIn: true });
				return true;
			});
		const signOutButton = () =>
			screen.getByRole("button", { name: NAV_TEXT.signOut });

		beforeEach(signInForReal);

		it("from the bar: the button goes away and focus moves to Sign out, not <body>", async () => {
			renderHeaderAt("/advertise");
			const [button] = demoButtons();
			(button as HTMLElement).focus();
			fireEvent.click(button as HTMLElement);

			await waitFor(() => expect(signOutButton()).toHaveFocus());
		});

		it("from «Try again» in the message: focus moves to Sign out too", async () => {
			vi.mocked(apiDemoLogin).mockRejectedValueOnce(new AuthRequestError(500));
			renderHeaderAt("/");
			fireEvent.click(demoButtons()[0] as HTMLElement);
			const retry = within(await screen.findByRole("alert")).getByRole(
				"button",
				{ name: NAV_TEXT.tryAgain },
			);
			retry.focus();
			fireEvent.click(retry);

			await waitFor(() => expect(signOutButton()).toHaveFocus());
		});

		it("from the phone menu: focus stays on the menu button after signing in", async () => {
			renderHeaderAt("/");
			const menuButton = openMenu();
			fireEvent.click(
				within(
					screen.getByRole("navigation", { name: NAV_TEXT.mobileNav }),
				).getByRole("button", { name: NAV_TEXT.tryDemo }),
			);

			await waitFor(() => expect(signOutButton()).toBeInTheDocument());
			// The focus move runs when the wait ends: check after that, not before
			await waitFor(() =>
				expect(screen.getByRole("status")).toBeEmptyDOMElement(),
			);
			expect(menuButton).toHaveFocus();
		});

		it("does not take focus back from where the visitor moved meanwhile", async () => {
			let finish: () => void = () => {};
			vi.mocked(apiDemoLogin).mockReturnValue(
				new Promise((resolve) => {
					finish = () => resolve();
				}),
			);
			renderHeaderAt("/");
			const [button] = demoButtons();
			(button as HTMLElement).focus();
			fireEvent.click(button as HTMLElement);
			const home = screen.getAllByRole("link")[0] as HTMLElement;
			home.focus();

			await act(async () => finish());

			await waitFor(() => expect(signOutButton()).toBeInTheDocument());
			expect(home).toHaveFocus();
		});

		it("where the bar is hidden (phones), «Try again» hands focus to the menu button", async () => {
			vi.mocked(apiDemoLogin).mockRejectedValueOnce(new AuthRequestError(500));
			// jsdom has no CSS: make focus() on the bar's Sign out do nothing, as on a hidden element
			const focus = HTMLElement.prototype.focus;
			const spy = vi
				.spyOn(HTMLElement.prototype, "focus")
				.mockImplementation(function (
					this: HTMLElement,
					options?: FocusOptions,
				) {
					if (this.textContent === NAV_TEXT.signOut) return;
					focus.call(this, options);
				});
			onTestFinished(() => spy.mockRestore());
			renderHeaderAt("/");
			fireEvent.click(demoButtons()[0] as HTMLElement);
			const retry = within(await screen.findByRole("alert")).getByRole(
				"button",
				{ name: NAV_TEXT.tryAgain },
			);
			retry.focus();
			fireEvent.click(retry);

			await waitFor(() =>
				expect(
					screen.getByRole("button", { name: NAV_TEXT.menu }),
				).toHaveFocus(),
			);
		});

		it("a mouse click that focused nothing (Safari, Firefox) moves no focus", async () => {
			renderHeaderAt("/");
			fireEvent.click(demoButtons()[0] as HTMLElement);

			await waitFor(() => expect(signOutButton()).toBeInTheDocument());
			await waitFor(() =>
				expect(screen.getByRole("status")).toBeEmptyDOMElement(),
			);
			expect(document.body).toHaveFocus();
		});

		it("«Try again» that fails again: focus goes to «Try again» in the new message", async () => {
			vi.mocked(apiDemoLogin).mockRejectedValue(new AuthRequestError(429));
			renderHeaderAt("/");
			fireEvent.click(demoButtons()[0] as HTMLElement);
			const retry = within(await screen.findByRole("alert")).getByRole(
				"button",
				{ name: NAV_TEXT.tryAgain },
			);
			retry.focus();
			fireEvent.click(retry);

			await waitFor(() => expect(apiDemoLogin).toHaveBeenCalledTimes(2));
			await waitFor(() =>
				expect(
					within(screen.getByRole("alert")).getByRole("button", {
						name: NAV_TEXT.tryAgain,
					}),
				).toHaveFocus(),
			);
		});

		it("«Try again» pressed before the failed attempt's effects have run: focus still goes to the new «Try again»", async () => {
			// A busy machine (CI with coverage) makes React run a commit's effects in a later task
			// than the commit. Each clock read here takes `PAST_SCHEDULER_SLICE_MS`, so it
			// yields after every task: the alert is on screen before the failure's effects have run.
			// Test-local: restored when the test ends
			let now = performance.now();
			const clock = vi
				.spyOn(performance, "now")
				.mockImplementation(() => (now += PAST_SCHEDULER_SLICE_MS));
			onTestFinished(() => clock.mockRestore());
			vi.mocked(apiDemoLogin).mockRejectedValue(new AuthRequestError(429));
			renderHeaderAt("/");
			fireEvent.click(demoButtons()[0] as HTMLElement);
			const retry = within(await screen.findByRole("alert")).getByRole(
				"button",
				{ name: NAV_TEXT.tryAgain },
			);
			// A cheap sign the spy is live; it does not prove the scheduler read it. The real guard:
			// after a React or scheduler upgrade, make the flag a plain boolean set at the press
			// again (as on main before this fix): this test must fail then
			expect(clock).toHaveBeenCalled();
			retry.focus();
			fireEvent.click(retry);

			await waitFor(() => expect(apiDemoLogin).toHaveBeenCalledTimes(2));
			await waitFor(() =>
				expect(
					within(screen.getByRole("alert")).getByRole("button", {
						name: NAV_TEXT.tryAgain,
					}),
				).toHaveFocus(),
			);
		});

		it("«Try again» pressed twice in one task: one request, and focus goes to the new «Try again»", async () => {
			vi.mocked(apiDemoLogin).mockRejectedValue(new AuthRequestError(429));
			renderHeaderAt("/");
			fireEvent.click(demoButtons()[0] as HTMLElement);
			const retry = within(await screen.findByRole("alert")).getByRole(
				"button",
				{ name: NAV_TEXT.tryAgain },
			);
			retry.focus();
			act(() => {
				retry.click();
				retry.click();
			});

			await waitFor(() =>
				expect(
					within(screen.getByRole("alert")).getByRole("button", {
						name: NAV_TEXT.tryAgain,
					}),
				).toHaveFocus(),
			);
			expect(apiDemoLogin).toHaveBeenCalledTimes(2);
		});

		it("a failed sign-in keeps focus on the button and does not move it later", async () => {
			vi.mocked(apiDemoLogin).mockRejectedValueOnce(new AuthRequestError(429));
			renderHeaderAt("/");
			const [button] = demoButtons();
			(button as HTMLElement).focus();
			fireEvent.click(button as HTMLElement);
			await screen.findByRole("alert");
			expect(button).toHaveFocus();

			// Signing in some other way later must not pull focus to Sign out
			(button as HTMLElement).blur();
			await act(async () => {
				useAuth.setState({ isLoggedIn: true });
			});
			expect(signOutButton()).not.toHaveFocus();
		});
	});
});
