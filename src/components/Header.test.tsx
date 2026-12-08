import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, Link, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "@/store/auth";
import Header from "./Header";
import { NAV_TEXT } from "./nav/navText";

vi.mock("virtual:ads-config", async () => ({
	...(await vi.importActual<object>("@/test/mocks/virtual-ads-config")),
	ENABLE_REPORTING: true,
}));

function renderHeaderAt(path: string) {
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

beforeEach(() => {
	useAuth.setState({ isLoggedIn: true, isLoading: false });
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

	it("shows Login and Sign up to a guest", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderHeaderAt("/");

		const nav = screen.getByRole("navigation", { name: NAV_TEXT.mainNav });
		expect(within(nav).getByRole("link", { name: /login/i })).toBeVisible();
		expect(within(nav).getByRole("link", { name: /sign up/i })).toBeVisible();
		expect(within(nav).queryByRole("link", { name: /stats/i })).toBeNull();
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
		expect(within(menu).getByRole("button", { name: /logout/i })).toBeVisible();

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

	it("gives a guest Login and Sign up in the menu", () => {
		useAuth.setState({ isLoggedIn: false, isLoading: false });
		renderHeaderAt("/");
		openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });

		expect(within(menu).getByRole("link", { name: /login/i })).toBeVisible();
		expect(within(menu).getByRole("link", { name: /sign up/i })).toBeVisible();
		expect(within(menu).queryByRole("button", { name: /logout/i })).toBeNull();
	});

	it("after choosing an item, focus is on the menu button, not lost", () => {
		renderHeaderAt("/");
		const button = openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });

		fireEvent.click(within(menu).getByRole("link", { name: /create ad/i }));

		expect(button).toHaveFocus();
		expect(button).toHaveAttribute("aria-expanded", "false");
	});

	it("Logout from the menu closes it, signs out and keeps focus on the button", () => {
		const logout = vi.fn(async () => {});
		useAuth.setState({ logout });
		const router = renderHeaderAt("/stats");
		const button = openMenu();
		const menu = screen.getByRole("navigation", { name: NAV_TEXT.mobileNav });

		fireEvent.click(within(menu).getByRole("button", { name: /logout/i }));

		expect(logout).toHaveBeenCalledTimes(1);
		expect(router.state.location.pathname).toBe("/");
		expect(
			screen.queryByRole("navigation", { name: NAV_TEXT.mobileNav }),
		).toBeNull();
		expect(button).toHaveFocus();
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
