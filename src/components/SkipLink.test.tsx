import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "@/store/auth";
import AdvertiserLayout from "./AdvertiserLayout";
import AuthLayout from "./AuthLayout";
import { NAV_TEXT } from "./nav/navText";
import ReaderLayout from "./ReaderLayout";
import { MAIN_CONTENT_ID } from "./SkipLink";

// The shells start ad auctions and render ad slots; neither matters for the skip link
vi.mock("@/lib/ads/boot", () => ({ useAuctionForSlots: vi.fn() }));
vi.mock("./ads/AdSlot", () => ({ default: () => null }));

const FOCUSABLE = "a[href], button:not([disabled]), input, select, textarea";
const PAGE_TEXT = "Page body";

function renderShell(shell: ReactElement, path: string) {
	const router = createMemoryRouter(
		[
			{
				element: shell,
				children: [{ path: "*", element: <p>{PAGE_TEXT}</p> }],
			},
		],
		{ initialEntries: [path] },
	);
	render(<RouterProvider router={router} />);
	return router;
}

const SHELLS = [
	{ name: "reader shell", shell: <ReaderLayout />, path: "/" },
	{ name: "auth shell", shell: <AuthLayout />, path: "/login" },
	{
		name: "reader shell with house slots",
		shell: <ReaderLayout ads="house" />,
		path: "/privacy",
	},
	{ name: "advertiser shell", shell: <AdvertiserLayout />, path: "/ads/demo" },
	{
		name: "advertiser shell with house slots",
		shell: <AdvertiserLayout houseAds />,
		path: "/stats",
	},
] as const;

beforeEach(() => {
	useAuth.setState({ isLoggedIn: false, isLoading: false });
});

describe.each(SHELLS)("skip link in the $name", ({ shell, path }) => {
	it("is the first focusable element and points at the one main landmark", async () => {
		renderShell(shell, path);
		await screen.findByText(PAGE_TEXT);

		const link = screen.getByRole("link", { name: NAV_TEXT.skipToContent });
		expect(document.querySelector(FOCUSABLE)).toBe(link);
		expect(link).toHaveAttribute("href", `#${MAIN_CONTENT_ID}`);

		const main = screen.getByRole("main");
		expect(document.querySelectorAll(`#${MAIN_CONTENT_ID}`)).toHaveLength(1);
		expect(main).toHaveAttribute("id", MAIN_CONTENT_ID);
		expect(main).toHaveAttribute("tabindex", "-1");
	});

	it("moves focus to main without changing the URL", async () => {
		const router = renderShell(shell, path);
		await screen.findByText(PAGE_TEXT);

		const link = screen.getByRole("link", { name: NAV_TEXT.skipToContent });
		const notPrevented = fireEvent.click(link);

		expect(notPrevented).toBe(false);
		expect(screen.getByRole("main")).toHaveFocus();
		expect(router.state.location.pathname).toBe(path);
		expect(router.state.location.hash).toBe("");
	});

	it("does nothing when the target is missing", async () => {
		renderShell(shell, path);
		await screen.findByText(PAGE_TEXT);
		const link = screen.getByRole("link", { name: NAV_TEXT.skipToContent });
		document.getElementById(MAIN_CONTENT_ID)?.removeAttribute("id");
		link.focus();
		// React reports a handler error on `window`, it does not throw out of fireEvent
		const errors: unknown[] = [];
		const onError = (event: ErrorEvent): void => {
			errors.push(event.error);
			event.preventDefault();
		};
		window.addEventListener("error", onError);
		try {
			fireEvent.click(link);
		} finally {
			window.removeEventListener("error", onError);
		}

		expect(errors).toEqual([]);
		expect(link).toHaveFocus();
	});
});
