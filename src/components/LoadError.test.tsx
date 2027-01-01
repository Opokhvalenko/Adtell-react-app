import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAuth } from "@/store/auth";
import { LoadError } from "./LoadError";
import { LOAD_ERROR_TEXT } from "./loadErrorText";
import { NAV_TEXT } from "./nav/navText";
import { OFFLINE_TEXT } from "./wakeUpText";

const TITLE = "Couldn’t load the list";
const MESSAGE = "The list is temporarily unavailable.";

type Props = Partial<Parameters<typeof LoadError>[0]>;

const view = (props: Props) => (
	<LoadError
		title={TITLE}
		level={2}
		message={MESSAGE}
		retrying={false}
		{...props}
	/>
);

const alert = () => screen.getByRole("alert");
const tryAgain = () =>
	screen.getByRole("button", { name: LOAD_ERROR_TEXT.retry });

beforeEach(() => {
	useAuth.setState({ isLoggedIn: true, isLoading: false, userId: "u1" });
});

describe("LoadError", () => {
	it.each([1, 2, 3] as const)("the title is a heading of level %i", (level) => {
		render(view({ level }));
		const title = screen.getByRole("heading", { level, name: TITLE });
		// Only the title of a whole page takes focus
		expect(title.hasAttribute("tabindex")).toBe(level === 1);
	});

	it.each([
		[1, true],
		// A part of a page tries again: the page's end stays on the screen
		[2, false],
		[3, false],
	] as const)(
		"level %i: a running retry hides the end of the page: %s",
		(level, hides) => {
			const { container, rerender } = render(view({ level }));
			const mark = () => container.querySelector("[data-page-loading]");
			expect(mark()).toBeNull();
			rerender(view({ level, retrying: true }));
			expect(mark() !== null).toBe(hides);
		},
	);

	it("reads out why, without the title and the button", () => {
		render(view({ onRetry: vi.fn() }));
		expect(alert().textContent).toBe(MESSAGE);
	});

	it("while it tries again: the same button keeps its focus and sends nothing more", () => {
		const onRetry = vi.fn();
		const { rerender } = render(view({ onRetry }));
		const button = tryAgain();
		button.focus();
		fireEvent.click(button);
		expect(onRetry).toHaveBeenCalledTimes(1);

		rerender(view({ onRetry, retrying: true }));
		expect(alert().textContent).toBe(LOAD_ERROR_TEXT.retrying);
		expect(alert().querySelector(".animate-spin")).not.toBeNull();
		expect(tryAgain()).toBe(button);
		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(button).toHaveFocus();
		fireEvent.click(button);
		expect(onRetry).toHaveBeenCalledTimes(1);
	});

	it("says its own words while it tries again", () => {
		render(view({ retrying: true, retryingText: "One minute…" }));
		expect(alert().textContent).toBe("One minute…");
	});

	it("offline: says so, and nothing spins", () => {
		render(view({ retrying: true, paused: true }));
		expect(alert().textContent).toBe(OFFLINE_TEXT);
		expect(alert().querySelector(".animate-spin")).toBeNull();
	});

	it("a retry that ends in a 401: the same button, still focused, is now «Sign in» and ends the session", () => {
		const onRetry = vi.fn();
		const { rerender } = render(view({ onRetry, retrying: true }));
		const button = tryAgain();
		button.focus();
		rerender(view({ onRetry, expired: true }));
		const signIn = screen.getByRole("button", { name: NAV_TEXT.signIn });
		expect(signIn).toBe(button);
		expect(signIn).toHaveFocus();
		expect(
			screen.queryByRole("button", { name: LOAD_ERROR_TEXT.retry }),
		).toBeNull();
		fireEvent.click(signIn);
		expect(useAuth.getState().isLoggedIn).toBe(false);
		expect(onRetry).not.toHaveBeenCalled();
	});

	it("no button when a second try cannot help; the other ways on stay", () => {
		render(view({ children: <a href="https://example.com/">Original</a> }));
		expect(screen.queryByRole("button")).toBeNull();
		expect(screen.getByRole("link", { name: "Original" })).toBeVisible();
	});
});
