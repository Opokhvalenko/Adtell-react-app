import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CreateAdShadow, { READY_TIMEOUT_MS } from "./CreateAdShadow";
import { CREATE_AD_TEXT } from "./createAdText";

/** The form page never gets shorter than this, whatever it reports. */
const MIN_HEIGHT_PX = 600;
const FORM_HEIGHT_PX = 900;
const START_HEIGHT = "1200px";
const THEME_DEBOUNCE_MS = 50;
const FORM_PATH = "/create-lineitem";

function renderForm() {
	const view = render(<CreateAdShadow />);
	const frame = screen.getByTitle<HTMLIFrameElement>(CREATE_AD_TEXT.frameTitle);
	const win = frame.contentWindow;
	if (!win) throw new Error("jsdom gave the iframe no window");
	return { ...view, frame, win };
}

function send(
	data: unknown,
	{ origin, source }: { origin: string; source: Window | null },
) {
	act(() => {
		window.dispatchEvent(new MessageEvent("message", { data, origin, source }));
	});
}

function sendReady(win: Window) {
	send({ type: "ready" }, { origin: window.location.origin, source: win });
}

function setDark(dark: boolean) {
	act(() => {
		document.documentElement.classList.toggle("dark", dark);
	});
}

function isHiddenFromUsers(frame: HTMLIFrameElement): boolean {
	return frame.hasAttribute("inert") && frame.classList.contains("opacity-0");
}

afterEach(() => {
	// Unmount first, so removing html.dark below starts no theme timer
	cleanup();
	vi.useRealTimers();
	vi.restoreAllMocks();
	document.documentElement.classList.remove("dark");
});

describe("CreateAdShadow messages from the form iframe", () => {
	it("frames the same-origin form page, never another host", () => {
		const { frame } = renderForm();
		expect(new URL(frame.src).pathname).toBe(FORM_PATH);
		expect(new URL(frame.src).origin).toBe(window.location.origin);
	});

	it("resizes on a resize message from the form's own window and origin", () => {
		const { frame, win } = renderForm();
		send(
			{ type: "resize", height: FORM_HEIGHT_PX },
			{ origin: window.location.origin, source: win },
		);
		expect(frame.style.height).toBe(`${FORM_HEIGHT_PX}px`);
	});

	it("never goes below the minimum height", () => {
		const { frame, win } = renderForm();
		send(
			{ type: "resize", height: 10 },
			{ origin: window.location.origin, source: win },
		);
		expect(frame.style.height).toBe(`${MIN_HEIGHT_PX}px`);
	});

	it.each([
		["another origin", "https://evil.example", "frame"],
		["the opaque null origin", "null", "frame"],
		["the right origin from another window", "own", "other"],
		["the right origin with no window", "own", "none"],
	] as const)("ignores a message from %s", (_name, origin, source) => {
		const { frame, win } = renderForm();
		const sources = { frame: win, other: window, none: null };
		const from = {
			origin: origin === "own" ? window.location.origin : origin,
			source: sources[source],
		};
		send({ type: "resize", height: FORM_HEIGHT_PX }, from);
		send({ type: "ready" }, from);
		expect(frame.style.height).toBe(START_HEIGHT);
		expect(screen.getByRole("status")).toHaveTextContent(
			CREATE_AD_TEXT.loading,
		);
		expect(isHiddenFromUsers(frame)).toBe(true);
	});

	it.each([
		["a string height", { type: "resize", height: "900" }],
		["a NaN height", { type: "resize", height: Number.NaN }],
		[
			"an infinite height",
			{ type: "resize", height: Number.POSITIVE_INFINITY },
		],
		["no type", { height: FORM_HEIGHT_PX }],
		["a plain string", "resize"],
		["null", null],
	])("ignores a message with %s", (_name, data) => {
		const { frame, win } = renderForm();
		send(data, { origin: window.location.origin, source: win });
		expect(frame.style.height).toBe(START_HEIGHT);
	});

	it("answers ready with the theme, addressed to its own origin only", () => {
		const { win } = renderForm();
		const post = vi.spyOn(win, "postMessage").mockImplementation(() => {});
		sendReady(win);
		expect(post).toHaveBeenCalledWith(
			{ type: "theme", dark: false },
			window.location.origin,
		);
	});

	it("answers every ready again, e.g. after the form reloaded", () => {
		const { win } = renderForm();
		const post = vi.spyOn(win, "postMessage").mockImplementation(() => {});
		sendReady(win);
		sendReady(win);
		expect(post).toHaveBeenCalledTimes(2);
	});

	it("removes its listeners on unmount", () => {
		const remove = vi.spyOn(window, "removeEventListener");
		const { unmount } = renderForm();
		unmount();
		const removed = remove.mock.calls.map(([type]) => type);
		expect(removed).toEqual(
			expect.arrayContaining(["message", "storage", "themechange"]),
		);
	});
});

describe("CreateAdShadow theme", () => {
	it("asks for the light form when the site is light", () => {
		const { frame } = renderForm();
		expect(new URL(frame.src).searchParams.get("theme")).toBe("light");
	});

	it("asks for the dark form when the site is dark", () => {
		setDark(true);
		const { frame } = renderForm();
		expect(new URL(frame.src).searchParams.get("theme")).toBe("dark");
	});

	it("sends a later theme change by message and never reloads the frame", async () => {
		vi.useFakeTimers();
		const { frame, win, rerender } = renderForm();
		const firstSrc = frame.src;
		const post = vi.spyOn(win, "postMessage").mockImplementation(() => {});
		sendReady(win);

		// The MutationObserver reports in a microtask, then debounces
		await act(async () => {
			document.documentElement.classList.add("dark");
		});
		act(() => vi.advanceTimersByTime(THEME_DEBOUNCE_MS));
		// Deliberate: a re-render must not rebuild `src` from the new theme
		rerender(<CreateAdShadow />);

		expect(post).toHaveBeenLastCalledWith(
			{ type: "theme", dark: true },
			window.location.origin,
		);
		expect(frame.src).toBe(firstSrc);
		expect(new URL(frame.src).searchParams.get("theme")).toBe("light");
	});

	it("corrects a theme change made before the form was ready", () => {
		const { win } = renderForm();
		const post = vi.spyOn(win, "postMessage").mockImplementation(() => {});
		setDark(true);
		sendReady(win);
		expect(post).toHaveBeenLastCalledWith(
			{ type: "theme", dark: true },
			window.location.origin,
		);
	});

	it("keeps the new-tab link plain, so a new tab follows its own theme", () => {
		setDark(true);
		renderForm();
		const link = screen.getByRole("link", {
			name: CREATE_AD_TEXT.fallbackLink,
		});
		expect(link.getAttribute("href")).toBe(FORM_PATH);
	});
});

describe("CreateAdShadow loading and broken states", () => {
	it("shows a skeleton and keeps the frame out of reach until ready", () => {
		const { frame, container } = renderForm();
		expect(screen.getByRole("status")).toHaveTextContent(
			CREATE_AD_TEXT.loading,
		);
		expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
		expect(isHiddenFromUsers(frame)).toBe(true);
	});

	it("does not treat the frame's load event as ready", () => {
		const { frame } = renderForm();
		fireEvent.load(frame);
		expect(screen.getByRole("status")).toBeInTheDocument();
		expect(isHiddenFromUsers(frame)).toBe(true);
	});

	it("shows the form on ready, and a second ready changes nothing", () => {
		const { frame, win, container } = renderForm();
		sendReady(win);
		sendReady(win);
		expect(screen.queryByRole("status")).toBeNull();
		expect(container.querySelector("[aria-busy='true']")).toBeNull();
		expect(frame.hasAttribute("inert")).toBe(false);
		expect(frame.classList.contains("opacity-0")).toBe(false);
	});

	it("is still loading 1 ms before the timeout", () => {
		vi.useFakeTimers();
		renderForm();
		act(() => vi.advanceTimersByTime(READY_TIMEOUT_MS - 1));
		expect(screen.queryByRole("alert")).toBeNull();
		expect(screen.getByRole("status")).toBeInTheDocument();
	});

	it("shows an error with a plain new-tab link when ready never comes", () => {
		vi.useFakeTimers();
		const { frame } = renderForm();
		act(() => vi.advanceTimersByTime(READY_TIMEOUT_MS));

		const alert = screen.getByRole("alert");
		expect(alert).toHaveTextContent(CREATE_AD_TEXT.broken);
		expect(alert.querySelector("a")?.getAttribute("href")).toBe(FORM_PATH);
		expect(screen.queryByRole("status")).toBeNull();
		// Collapsed, never display:none: the frame keeps loading for a late ready
		expect(frame.hasAttribute("inert")).toBe(true);
		expect(frame.hidden).toBe(false);
		expect(frame.classList.contains("hidden")).toBe(false);
		expect(screen.getByTestId("form-frame-wrap")).toHaveClass(
			"h-0",
			"overflow-hidden",
		);
	});

	it("shows the form when ready comes after the timeout", () => {
		vi.useFakeTimers();
		const { frame, win } = renderForm();
		act(() => vi.advanceTimersByTime(READY_TIMEOUT_MS));
		sendReady(win);
		expect(screen.queryByRole("alert")).toBeNull();
		expect(frame.hasAttribute("inert")).toBe(false);
		expect(screen.getByTestId("form-frame-wrap")).not.toHaveClass("h-0");
	});

	it("keeps the error when a ready comes from another origin", () => {
		vi.useFakeTimers();
		const { win } = renderForm();
		act(() => vi.advanceTimersByTime(READY_TIMEOUT_MS));
		send({ type: "ready" }, { origin: "https://evil.example", source: win });
		expect(screen.getByRole("alert")).toBeInTheDocument();
	});

	it("never shows the error once the form was ready in time", () => {
		vi.useFakeTimers();
		const { win } = renderForm();
		act(() => vi.advanceTimersByTime(READY_TIMEOUT_MS - 1000));
		sendReady(win);
		act(() => vi.advanceTimersByTime(READY_TIMEOUT_MS * 2));
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it("leaves no timer behind on unmount", () => {
		vi.useFakeTimers();
		const { unmount } = renderForm();
		unmount();
		expect(vi.getTimerCount()).toBe(0);
	});
});

describe("CreateAdShadow frame sandbox", () => {
	it("lets only a user's click navigate the site out of the frame", () => {
		const { frame } = renderForm();
		const tokens = (frame.getAttribute("sandbox") ?? "").split(/\s+/);
		expect(tokens).toContain("allow-top-navigation-by-user-activation");
		expect(tokens).not.toContain("allow-top-navigation");
		expect(tokens).toEqual(
			expect.arrayContaining(["allow-same-origin", "allow-scripts"]),
		);
	});

	it("loads the frame eagerly: it is the top of the page", () => {
		const { frame } = renderForm();
		expect(frame.getAttribute("loading")).toBeNull();
	});
});
