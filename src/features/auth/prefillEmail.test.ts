import { describe, expect, it } from "vitest";
import { prefillEmailFrom, withPrefillEmail } from "./prefillEmail";

describe("withPrefillEmail", () => {
	it("keeps the saved page next to the email", () => {
		const from = { pathname: "/stats" };
		expect(withPrefillEmail({ from }, "a@example.com")).toEqual({
			from,
			email: "a@example.com",
		});
	});

	it.each([undefined, null, "x", {}])(
		"starts a fresh state from %j",
		(state) => {
			expect(withPrefillEmail(state, "a@example.com")).toEqual({
				email: "a@example.com",
			});
		},
	);
});

describe("prefillEmailFrom", () => {
	it("returns a valid email, trimmed like the field", () => {
		expect(prefillEmailFrom({ email: "a@example.com" })).toBe("a@example.com");
		expect(prefillEmailFrom({ email: "  a@example.com " })).toBe(
			"a@example.com",
		);
	});

	it.each([
		["no state", undefined],
		["null state", null],
		["a string state", "a@example.com"],
		["no email", { from: { pathname: "/stats" } }],
		["a number", { email: 42 }],
		["not an email", { email: "not-an-email" }],
		["an empty email", { email: "  " }],
	])("ignores %s", (_, state) => {
		expect(prefillEmailFrom(state)).toBeUndefined();
	});
});
