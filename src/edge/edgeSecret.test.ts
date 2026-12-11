import { describe, expect, it } from "vitest";
import { EDGE_SECRET_HEADER, withEdgeSecret } from "./edgeSecret";

const SECRET = "a".repeat(64);
const OTHER = "b".repeat(64);

describe("withEdgeSecret", () => {
	it("sets the configured secret and keeps the other headers", () => {
		const headers = withEdgeSecret(
			new Headers({ cookie: "sid=1", "x-forwarded-for": "203.0.113.7" }),
			SECRET,
		);
		expect(headers.get(EDGE_SECRET_HEADER)).toBe(SECRET);
		expect(headers.get("cookie")).toBe("sid=1");
		expect(headers.get("x-forwarded-for")).toBe("203.0.113.7");
	});

	it("replaces a client-sent secret", () => {
		const headers = withEdgeSecret(
			new Headers({ [EDGE_SECRET_HEADER]: OTHER }),
			SECRET,
		);
		expect(headers.get(EDGE_SECRET_HEADER)).toBe(SECRET);
	});

	it.each([
		["unset", undefined],
		["empty", ""],
		["trailing newline", `${SECRET}\n`],
		["spaces", ` ${SECRET} `],
		["short", "a".repeat(63)],
		["upper case", "A".repeat(64)],
		["not hex", "з".repeat(64)],
	])(
		"drops a client-sent secret and adds none when the configured one is %s",
		(_case, secret) => {
			const incoming = new Headers({ [EDGE_SECRET_HEADER]: OTHER });
			const headers = withEdgeSecret(incoming, secret);
			expect(headers.has(EDGE_SECRET_HEADER)).toBe(false);
		},
	);

	it("does not change the incoming headers", () => {
		const incoming = new Headers({ [EDGE_SECRET_HEADER]: OTHER });
		withEdgeSecret(incoming, SECRET);
		expect(incoming.get(EDGE_SECRET_HEADER)).toBe(OTHER);
	});
});
