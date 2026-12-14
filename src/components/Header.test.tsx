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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import { PATHS } from "@/routes/paths";
import { useAuth } from "@/store/auth";
import Header from "./Header";
import { BRAND_NAME } from "./Logo";
import { NAV_TEXT } from "./nav/navText";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

vi.mock("virtual:ads-config", async () => ({
	...(await vi.importActual<object>("@/test/mocks/virtual-ads-config")),
	ENABLE_REPORTING: true,
}));

type Entry = string | { pathname: string; search?: string; state?: unknown };

function renderHeaderAt(path: Entry) {
	const router = createMemoryRouter(
		[
			{
				path: "*",
				element: (
					<>
						<Header />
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
		expect(
			within(nav).queryByRole("link", { name: NAV_TEXT.advertise }),
		).toBeNull();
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
