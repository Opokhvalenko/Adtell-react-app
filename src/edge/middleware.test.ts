// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import middleware from "../../middleware";
import {
	EDGE_SECRET_HEADER,
	VISITOR_COUNTRY_HEADER,
	VISITOR_IP_HEADER,
} from "./edgeSecret";

const SECRET = "c".repeat(64);
const CLIENT_SECRET = "d".repeat(64);
/** Vercel sets `x-real-ip` to the visitor's address; `ipAddress()` reads it. */
const VISITOR_IP = "93.184.216.34";
const FORGED_IP = "192.0.2.1";
/** Vercel sets `x-vercel-ip-country` (what `geolocation().country` returns). */
const VERCEL_COUNTRY = "x-vercel-ip-country";
/** How `@vercel/functions` `next()` hands the upstream request headers to Vercel. */
const OVERRIDE_LIST = "x-middleware-override-headers";
const OVERRIDE_PREFIX = "x-middleware-request-";

function run(headers: HeadersInit) {
	const res = middleware(
		new Request("https://site.example/api/feed", { headers }),
	);
	const upstream = (res.headers.get(OVERRIDE_LIST) ?? "").split(",");
	const sent = (name: string) => res.headers.get(`${OVERRIDE_PREFIX}${name}`);
	return { res, upstream, sent };
}

describe("edge middleware", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("continues the request with the secret, the visitor and the visitor's own headers", () => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const visitor = {
			cookie: "sid=1",
			"content-type": "multipart/form-data; boundary=x",
			"x-forwarded-host": "site.example",
			"x-forwarded-proto": "https",
		};
		const { res, upstream, sent } = run({
			...visitor,
			"x-real-ip": VISITOR_IP,
		});
		expect(res.headers.get("x-middleware-next")).toBe("1");
		expect(sent(EDGE_SECRET_HEADER)).toBe(SECRET);
		expect(sent(VISITOR_IP_HEADER)).toBe(VISITOR_IP);
		for (const [name, value] of Object.entries(visitor)) {
			expect(upstream).toContain(name);
			expect(sent(name)).toBe(value);
		}
	});

	it.each([
		["IPv6", "2a00:1450:4001:80b::200e"],
		["IPv4-mapped IPv6", `::ffff:${VISITOR_IP}`],
	])("forwards an %s visitor as Vercel reports it", (_case, ip) => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const { sent } = run({ "X-Real-IP": ip });
		expect(sent(VISITOR_IP_HEADER)).toBe(ip);
		expect(sent(EDGE_SECRET_HEADER)).toBe(SECRET);
	});

	it("sends neither header when the visitor address comes twice", () => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const headers = new Headers({ cookie: "sid=1" });
		headers.append("X-Real-IP", VISITOR_IP);
		headers.append("x-real-ip", FORGED_IP);
		const { res, upstream } = run(headers);
		expect(res.headers.get("x-middleware-next")).toBe("1");
		expect(upstream).toContain("cookie");
		expect(upstream).not.toContain(EDGE_SECRET_HEADER);
		expect(upstream).not.toContain(VISITOR_IP_HEADER);
	});

	it("replaces a client-sent secret and visitor in any letter case", () => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const { sent } = run({
			"X-AdTell-Edge-Secret": CLIENT_SECRET,
			"X-AdTell-Visitor-Ip": FORGED_IP,
			"x-real-ip": VISITOR_IP,
		});
		expect(sent(EDGE_SECRET_HEADER)).toBe(SECRET);
		expect(sent(VISITOR_IP_HEADER)).toBe(VISITOR_IP);
	});

	it("never forwards the client's own address headers", () => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const { upstream } = run({
			"x-forwarded-for": FORGED_IP,
			"x-vercel-forwarded-for": FORGED_IP,
			"x-real-ip": VISITOR_IP,
		});
		for (const name of [
			"x-forwarded-for",
			"x-vercel-forwarded-for",
			"x-real-ip",
		]) {
			expect(upstream).not.toContain(name);
		}
	});

	it.each([
		["missing", undefined],
		["not an address", "unknown"],
		["a list", `${VISITOR_IP}, ${FORGED_IP}`],
		["with a port", `${VISITOR_IP}:443`],
	])(
		"with the visitor address %s: sends neither the secret nor a visitor",
		(_case, realIp) => {
			vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
			const { res, upstream } = run({
				[EDGE_SECRET_HEADER]: CLIENT_SECRET,
				[VISITOR_IP_HEADER]: FORGED_IP,
				cookie: "sid=1",
				...(realIp === undefined ? {} : { "x-real-ip": realIp }),
			});
			expect(res.headers.get("x-middleware-next")).toBe("1");
			expect(upstream).toContain("cookie");
			expect(upstream).not.toContain(EDGE_SECRET_HEADER);
			expect(upstream).not.toContain(VISITOR_IP_HEADER);
		},
	);

	it.each([
		["unset", undefined],
		["with a pasted newline", `${SECRET}\n`],
	])(
		"with the env value %s: does not throw and drops a client-sent secret and visitor",
		(_case, value) => {
			vi.stubEnv("EDGE_PROXY_SECRET", value);
			const { res, upstream } = run({
				[EDGE_SECRET_HEADER]: CLIENT_SECRET,
				[VISITOR_IP_HEADER]: FORGED_IP,
				"x-real-ip": VISITOR_IP,
				cookie: "sid=1",
			});
			expect(res.headers.get("x-middleware-next")).toBe("1");
			// The override list exists (a bare `next()` without it forwards every client header)…
			expect(upstream).toContain("cookie");
			// …and neither header is in it = not sent upstream at all
			expect(upstream).not.toContain(EDGE_SECRET_HEADER);
			expect(upstream).not.toContain(VISITOR_IP_HEADER);
		},
	);

	it("sends the country Vercel reports, with the secret and the visitor", () => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const { sent } = run({
			"x-real-ip": VISITOR_IP,
			[VERCEL_COUNTRY]: "UA",
			"X-AdTell-Visitor-Country": "DE",
		});
		expect(sent(VISITOR_COUNTRY_HEADER)).toBe("UA");
		expect(sent(EDGE_SECRET_HEADER)).toBe(SECRET);
	});

	it.each([
		["Vercel reports no country", {}],
		["the country is not two capital letters", { [VERCEL_COUNTRY]: "ukr" }],
	])("drops a client-sent country when %s", (_case, vercel) => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const { res, upstream } = run({
			"x-real-ip": VISITOR_IP,
			[VISITOR_COUNTRY_HEADER]: "DE",
			cookie: "sid=1",
			...vercel,
		});
		expect(res.headers.get("x-middleware-next")).toBe("1");
		expect(upstream).toContain("cookie");
		expect(upstream).toContain(EDGE_SECRET_HEADER);
		expect(upstream).not.toContain(VISITOR_COUNTRY_HEADER);
	});

	it("drops a client-sent country without the secret, even when Vercel reports one", () => {
		vi.stubEnv("EDGE_PROXY_SECRET", undefined);
		const { upstream } = run({
			"x-real-ip": VISITOR_IP,
			[VERCEL_COUNTRY]: "UA",
			[VISITOR_COUNTRY_HEADER]: "DE",
			cookie: "sid=1",
		});
		expect(upstream).toContain("cookie");
		expect(upstream).not.toContain(VISITOR_COUNTRY_HEADER);
	});

	it("keeps working when Vercel's city header is malformed", () => {
		vi.stubEnv("EDGE_PROXY_SECRET", SECRET);
		const { sent } = run({
			"x-real-ip": VISITOR_IP,
			[VERCEL_COUNTRY]: "UA",
			// `geolocation()` would throw a URIError decoding this
			"x-vercel-ip-city": "%E0",
		});
		expect(sent(VISITOR_COUNTRY_HEADER)).toBe("UA");
	});
});
