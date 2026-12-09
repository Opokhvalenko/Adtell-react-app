import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CreateAdShadow from "./CreateAdShadow";

/** The form page never gets shorter than this, whatever it reports. */
const MIN_HEIGHT_PX = 600;
const FORM_HEIGHT_PX = 900;
const START_HEIGHT = "1200px";

function renderForm() {
	const view = render(<CreateAdShadow />);
	const frame = screen.getByTitle<HTMLIFrameElement>("Create Line Item");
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

describe("CreateAdShadow messages from the form iframe", () => {
	afterEach(() => vi.restoreAllMocks());

	it("frames the same-origin form page, never another host", () => {
		const { frame } = renderForm();
		expect(frame.getAttribute("src")).toBe("/create-lineitem");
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
		send(
			{ type: "resize", height: FORM_HEIGHT_PX },
			{
				origin: origin === "own" ? window.location.origin : origin,
				source: sources[source],
			},
		);
		expect(frame.style.height).toBe(START_HEIGHT);
	});

	it.each([
		["a string height", { type: "resize", height: "900" }],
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
		send({ type: "ready" }, { origin: window.location.origin, source: win });
		expect(post).toHaveBeenCalledWith(
			{ type: "theme", dark: false },
			window.location.origin,
		);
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
