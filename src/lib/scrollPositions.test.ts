import { afterEach, describe, expect, it } from "vitest";
import { markHistoryEntry } from "./scrollPositions";

afterEach(() => window.history.replaceState(null, ""));

describe("markHistoryEntry", () => {
	it("gives every new page load its own key", () => {
		window.history.replaceState(null, "");
		markHistoryEntry();
		const first: unknown = window.history.state.key;
		window.history.replaceState(null, "");
		markHistoryEntry();
		expect(first).toEqual(expect.any(String));
		expect(window.history.state.key).toEqual(expect.any(String));
		expect(window.history.state.key).not.toBe(first);
	});

	it("keeps the key of a page that is reloaded or returned to, and the router's own state", () => {
		const state = { key: "abc", idx: 2, usr: { title: "Card title" } };
		window.history.replaceState(state, "");
		markHistoryEntry();
		expect(window.history.state).toEqual(state);
	});

	it("adds the key without dropping what is already there", () => {
		window.history.replaceState({ idx: 3 }, "");
		markHistoryEntry();
		expect(window.history.state).toEqual({ idx: 3, key: expect.any(String) });
	});
});
