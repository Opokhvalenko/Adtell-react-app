import type { ErrorEvent } from "@sentry/react";
import { describe, expect, it } from "vitest";
import {
	FILTERED,
	redact,
	redactText,
	scrubEvent,
	stripUrl,
} from "./sentryScrub";

const baseEvent = (patch: Partial<ErrorEvent> = {}): ErrorEvent => ({
	type: undefined,
	message: "boom",
	...patch,
});

describe("stripUrl", () => {
	it.each([
		[
			"https://adtell.app/login?email=a@b.c&token=x",
			"https://adtell.app/login",
		],
		["https://adtell.app/news#section", "https://adtell.app/news"],
		["/stats?from=1#x", "/stats"],
		["https://adtell.app/plain", "https://adtell.app/plain"],
		["", ""],
	])("%s → %s", (input, expected) => {
		expect(stripUrl(input)).toBe(expected);
	});
});

describe("redactText", () => {
	it.each([
		[
			"Cannot load https://adtell.app/api/user?email=a@b.c&x=1 (500)",
			"Cannot load https://adtell.app/api/user (500)",
		],
		["GET /api/auth/me?sid=abc failed", "GET /api/auth/me failed"],
		["User a.b+tag@mail.example.com not found", `User ${FILTERED} not found`],
		["Що сталося? Нічого", "Що сталося? Нічого"],
		["plain message", "plain message"],
	])("%s", (input, expected) => {
		expect(redactText(input)).toBe(expected);
	});
});

describe("redactText: emails, tokens, secrets in free text", () => {
	it.each([
		["Нема користувача user@пошта.укр", `Нема користувача ${FILTERED}`],
		["mail a%40b.co bounced", `mail ${FILTERED} bounced`],
		["Authorization: Bearer abc.def-123", `Authorization: Bearer ${FILTERED}`],
		[
			"bad jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig_x",
			`bad jwt ${FILTERED}`,
		],
		["retry with token=abc123&x=1", `retry with token=${FILTERED}&x=1`],
		["sid=s3cr3t expired", `sid=${FILTERED} expired`],
		[
			"csrf_token=abc id_token=def",
			`csrf_token=${FILTERED} id_token=${FILTERED}`,
		],
		[
			'Request failed: {"token":"abc123"}',
			`Request failed: {"token":"${FILTERED}"}`,
		],
		["login error password: hunter2", `login error password: ${FILTERED}`],
		["resid=5 consid=7", "resid=5 consid=7"],
		["x-api-key: abc123", `x-api-key: ${FILTERED}`],
		[
			"secret_key=abc access_token_value=def",
			`secret_key=${FILTERED} access_token_value=${FILTERED}`,
		],
		['body {\\"token\\":\\"abc\\"}', `body {\\"token\\":\\"${FILTERED}\\"}`],
		['{"password":"my secret pass"}', `{"password":"${FILTERED}"}`],
		["{'api_key': 'k 1'}", `{'api_key': '${FILTERED}'}`],
		["user_sid=abc", `user_sid=${FILTERED}`],
		['{"password":"pa\\"ss"}', `{"password":"${FILTERED}"}`],
		["{'pw_token': 'it\\'s'}", `{'pw_token': '${FILTERED}'}`],
		["Use and/or? maybe", "Use and/or? maybe"],
	])("%s", (input, expected) => {
		expect(redactText(input)).toBe(expected);
	});
});

/**
 * Loose on purpose: a parallel CI run can be slow, while the bug it guards against
 * (regexes on an uncut 50 000-char token) took over 4 s.
 */
const FAST_ENOUGH_MS = 1000;

describe("redactText on long text", () => {
	it("cuts a long token fast instead of freezing the page", () => {
		const dataUrl = `data:image/png;base64,${"A".repeat(50_000)}`;

		const started = performance.now();
		const out = redactText(dataUrl);

		expect(performance.now() - started).toBeLessThan(FAST_ENOUGH_MS);
		expect(out).toBe("…");
	});

	it("keeps a long multi-line component stack whole", () => {
		const stack = Array.from(
			{ length: 200 },
			(_, i) =>
				`    at Component${i} (https://adtell.app/assets/index.js:1:${i})`,
		).join("\n");

		expect(redactText(stack)).toBe(stack);
	});

	// Inputs under the cut, so the regexes themselves run on the worst shapes
	it.each([
		["slashes", `x ${"/".repeat(997)}`],
		["email-like", `x ${"a".repeat(498)}@${"b.".repeat(249)}`],
		["secret prefix", `x ${"a".repeat(990)}token`],
	])("stays fast on a worst-case %s line", (_, line) => {
		const started = performance.now();
		const out = redactText(line);
		expect(performance.now() - started).toBeLessThan(FAST_ENOUGH_MS);
		expect(out).not.toBe("…");
	});

	it("does not leak half an email at the cut", () => {
		const text = `${"word ".repeat(199)}abcd@example.com tail`;

		const out = redactText(text);

		expect(out.length).toBeLessThanOrEqual(1001);
		expect(out.endsWith("…")).toBe(true);
		expect(out).not.toContain("@");
	});
});

describe("redact", () => {
	it("filters sensitive keys at any depth, case-insensitive", () => {
		const input = {
			where: "login",
			password: "hunter2",
			nested: {
				accessToken: "t",
				Authorization: "Bearer x",
				user: { Email: "a@b.c", id: "42" },
			},
			list: [{ client_secret: "s" }, "keep"],
		};

		expect(redact(input)).toEqual({
			where: "login",
			password: FILTERED,
			nested: {
				accessToken: FILTERED,
				Authorization: FILTERED,
				user: { Email: FILTERED, id: "42" },
			},
			list: [{ client_secret: FILTERED }, "keep"],
		});
	});

	it("removes emails from URL paths and from/to values", () => {
		expect(
			redact({
				url: "/api/users/john@x.com/profile?x=1",
				to: "john@x.com",
				from: "mailto:a@b.co",
			}),
		).toEqual({
			url: `/api/users/${FILTERED}/profile`,
			to: FILTERED,
			from: `mailto:${FILTERED}`,
		});
	});

	it("filters jwt, csrf, credential and sid keys", () => {
		expect(
			redact({
				jwt: "x",
				csrfToken: "y",
				credentials: "z",
				sid: "s",
				side: "L",
			}),
		).toEqual({
			jwt: FILTERED,
			csrfToken: FILTERED,
			credentials: FILTERED,
			sid: FILTERED,
			side: "L",
		});
	});

	it("strips query strings from url-like keys", () => {
		expect(
			redact({ url: "/api/feed?token=x", from: "/a?b=1", to: "/c#d" }),
		).toEqual({ url: "/api/feed", from: "/a", to: "/c" });
	});

	it("keeps unicode keys and values that are not sensitive", () => {
		expect(redact({ ключ: "значення 🚀", userEmail: "a@b.c" })).toEqual({
			ключ: "значення 🚀",
			userEmail: FILTERED,
		});
	});

	it("does not filter harmless keys that only contain «pass»", () => {
		expect(redact({ bypass: 1, passive: true, compass: "N" })).toEqual({
			bypass: 1,
			passive: true,
			compass: "N",
		});
	});

	it("strips URLs under dotted and referrer-like keys", () => {
		expect(
			redact({ "http.url": "x?a=1", referrer: "y#z", pathname: "/p" }),
		).toEqual({ "http.url": "x", referrer: "y", pathname: "/p" });
	});

	it("keeps name and redacted message of an Error value", () => {
		expect(redact({ cause: new TypeError("no user a@b.co") })).toEqual({
			cause: { name: "TypeError", message: `no user ${FILTERED}` },
		});
	});

	it("does not loop forever on circular objects", () => {
		type Loop = { name: string; self?: Loop };
		const loop: Loop = { name: "a" };
		loop.self = loop;

		expect(JSON.stringify(redact(loop))).toContain(FILTERED);
	});

	it("does not touch the input object", () => {
		const input = { password: "x" };
		redact(input);
		expect(input.password).toBe("x");
	});
});

describe("scrubEvent", () => {
	it("drops cookies, headers and query string from the request", () => {
		const event = scrubEvent(
			baseEvent({
				request: {
					url: "https://adtell.app/login?email=a@b.c",
					cookies: { session: "abc" },
					headers: { Cookie: "session=abc", "User-Agent": "x" },
					query_string: "email=a@b.c",
				},
			}),
		);

		expect(event.request).toEqual({
			url: "https://adtell.app/login",
			headers: { "User-Agent": "x" },
		});
	});

	it("filters a JSON string body and an object body", () => {
		const fromString = scrubEvent(
			baseEvent({
				request: { data: JSON.stringify({ email: "a@b.c", title: "Ad" }) },
			}),
		);
		const fromObject = scrubEvent(
			baseEvent({ request: { data: { token: "t", size: "300x250" } } }),
		);

		expect(fromString.request?.data).toEqual({ email: FILTERED, title: "Ad" });
		expect(fromObject.request?.data).toEqual({
			token: FILTERED,
			size: "300x250",
		});
	});

	it("filters a non-JSON string body that mentions a secret", () => {
		const event = scrubEvent(
			baseEvent({ request: { data: "password=hunter2&x=1" } }),
		);
		expect(event.request?.data).toBe(FILTERED);
	});

	it("strips the query from the transaction name", () => {
		const event = scrubEvent(baseEvent({ transaction: "/login?next=/stats" }));
		expect(event.transaction).toBe("/login");
	});

	it("removes an email from the page URL and the transaction", () => {
		const event = scrubEvent(
			baseEvent({
				request: { url: "https://adtell.app/u/a@b.co" },
				transaction: "/u/a@b.co",
			}),
		);
		expect(event.request?.url).toBe(`https://adtell.app/u/${FILTERED}`);
		expect(event.transaction).toBe(`/u/${FILTERED}`);
	});

	it("redacts tags and strips queries from stack frame files", () => {
		const event = scrubEvent(
			baseEvent({
				tags: { component: "frontend", userEmail: "a@b.co" },
				exception: {
					values: [
						{
							type: "Error",
							stacktrace: {
								frames: [
									{
										filename: "https://adtell.app/assets/a.js?v=1",
										abs_path: "https://adtell.app/assets/a.js#x",
										lineno: 1,
									},
								],
							},
						},
					],
				},
			}),
		);

		expect(event.tags).toEqual({ component: "frontend", userEmail: FILTERED });
		expect(event.exception?.values?.[0].stacktrace?.frames).toEqual([
			{
				filename: "https://adtell.app/assets/a.js",
				abs_path: "https://adtell.app/assets/a.js",
				lineno: 1,
			},
		]);
	});

	it("redacts extra, contexts and breadcrumb data", () => {
		const event = scrubEvent(
			baseEvent({
				extra: { where: "AdSlot:mount", token: "t" },
				contexts: { auth: { email: "a@b.c", role: "user" } },
				breadcrumbs: [
					{
						category: "fetch",
						data: { url: "/api/auth/me?sid=1", method: "GET" },
					},
					{ category: "navigation", data: { from: "/a?x=1", to: "/b#c" } },
				],
			}),
		);

		expect(event.extra).toEqual({ where: "AdSlot:mount", token: FILTERED });
		expect(event.contexts).toEqual({ auth: { email: FILTERED, role: "user" } });
		expect(event.breadcrumbs).toEqual([
			{ category: "fetch", data: { url: "/api/auth/me", method: "GET" } },
			{ category: "navigation", data: { from: "/a", to: "/b" } },
		]);
	});

	it("redacts exception values, the message and breadcrumb messages", () => {
		const event = scrubEvent(
			baseEvent({
				message: "login failed for a@b.co",
				logentry: { message: "GET /api/x?token=t" },
				exception: {
					values: [
						{ type: "Error", value: "Cannot load /api/user?email=a@b.c" },
						{ type: "Error" },
					],
				},
				breadcrumbs: [{ category: "console", message: "sent to a@b.co" }],
			}),
		);

		expect(event.message).toBe(`login failed for ${FILTERED}`);
		expect(event.logentry?.message).toBe("GET /api/x");
		expect(event.exception?.values).toEqual([
			{ type: "Error", value: "Cannot load /api/user" },
			{ type: "Error" },
		]);
		expect(event.breadcrumbs?.[0].message).toBe(`sent to ${FILTERED}`);
	});

	it("removes an email used as the user id", () => {
		const event = scrubEvent(baseEvent({ user: { id: "a@b.co" } }));
		expect(event.user).toEqual({ id: FILTERED });
	});

	it("sends an empty user when there is no id", () => {
		const event = scrubEvent(baseEvent({ user: { email: "a@b.co" } }));
		expect(event.user).toEqual({});
	});

	it("keeps only the id of the user", () => {
		const event = scrubEvent(
			baseEvent({ user: { id: "42", email: "a@b.c", ip_address: "1.2.3.4" } }),
		);
		expect(event.user).toEqual({ id: "42" });
	});

	it("leaves an event without request or extras unchanged", () => {
		const event = baseEvent({ tags: { component: "frontend" } });
		expect(scrubEvent(event)).toEqual(event);
	});

	it("keeps a large harmless payload whole", () => {
		const big = { items: Array.from({ length: 500 }, (_, i) => ({ i })) };
		const event = scrubEvent(baseEvent({ extra: big }));
		expect(event.extra).toEqual(big);
	});
});
