// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import middleware from "../../middleware";
import { EDGE_SECRET_HEADER } from "./edgeSecret";

const SECRET = "c".repeat(64);
const CLIENT_SECRET = "d".repeat(64);
/** How `@vercel/functions` `next()` hands the upstream request headers to Vercel. */
const OVERRIDE_LIST = "x-middleware-override-headers";
const OVERRIDE_PREFIX = "x-middleware-request-";

function run(headers: Record<string, string>) {
	const res = middleware(
		new Request("https://site.example/api/feed", { headers }),
	);
	const upstream = (res.headers.get(OVERRIDE_LIST) ?? "").split(",");
	return { res, upstream };
}

describe("edge middleware", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("continues the request with the secret and the visitor's own headers", () => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const visitor = {
			cookie: "sid=1",
			"x-forwarded-for": "203.0.113.7",
			"content-type": "multipart/form-data; boundary=x",
		};
		const { res, upstream } = run(visitor);
		expect(res.headers.get("x-middleware-next")).toBe("1");
		expect(res.headers.get(`${OVERRIDE_PREFIX}${EDGE_SECRET_HEADER}`)).toBe(
			SECRET,
		);
		for (const [name, value] of Object.entries(visitor)) {
			expect(upstream).toContain(name);
			expect(res.headers.get(`${OVERRIDE_PREFIX}${name}`)).toBe(value);
		}
	});

	it("replaces a client-sent secret in any letter case", () => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const { res } = run({ "X-AdTell-Edge-Secret": CLIENT_SECRET });
		expect(res.headers.get(`${OVERRIDE_PREFIX}${EDGE_SECRET_HEADER}`)).toBe(
			SECRET,
		);
	});

	it.each([
		["unset", undefined],
		["with a pasted newline", `${SECRET}\n`],
	])(
		"with the env value %s: does not throw and drops a client-sent secret",
		(_case, value) => {
			vi.stubEnv("EDGE_PROXY_SECRET", value);
			const { res, upstream } = run({
				[EDGE_SECRET_HEADER]: CLIENT_SECRET,
				cookie: "sid=1",
			});
			expect(res.headers.get("x-middleware-next")).toBe("1");
			// The override list exists (a bare `next()` without it forwards every client header)…
			expect(upstream).toContain("cookie");
			// …and the secret is not in it = not sent upstream at all
			expect(upstream).not.toContain(EDGE_SECRET_HEADER);
		},
	);
});
