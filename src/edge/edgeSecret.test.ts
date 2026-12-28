import { describe, expect, it } from "vitest";
import {
	CLIENT_ADDRESS_HEADERS,
	EDGE_SECRET_HEADER,
	VISITOR_COUNTRY_HEADER,
	VISITOR_IP_HEADER,
	withEdgeSecret,
} from "./edgeSecret";

const SECRET = "a".repeat(64);
const OTHER = "b".repeat(64);
/** The address Vercel reports for the visitor (already checked to be an IP by the caller). */
const VISITOR_IP = "93.184.216.34";
const FORGED_IP = "192.0.2.1";
/** The country Vercel reports for the visitor, and one a client could send itself. */
const COUNTRY = "UA";
const FORGED_COUNTRY = "DE";

describe("withEdgeSecret", () => {
	it("sets the secret and the visitor, and keeps the other headers", () => {
		const headers = withEdgeSecret(
			new Headers({
				cookie: "sid=1",
				"content-type": "application/json",
				"x-forwarded-host": "site.example",
				"x-forwarded-proto": "https",
			}),
			SECRET,
			VISITOR_IP,
		);
		expect(headers.get(EDGE_SECRET_HEADER)).toBe(SECRET);
		expect(headers.get(VISITOR_IP_HEADER)).toBe(VISITOR_IP);
		expect(headers.get("cookie")).toBe("sid=1");
		expect(headers.get("content-type")).toBe("application/json");
		expect(headers.get("x-forwarded-host")).toBe("site.example");
		expect(headers.get("x-forwarded-proto")).toBe("https");
	});

	it("replaces a client-sent secret and visitor", () => {
		const headers = withEdgeSecret(
			new Headers({
				[EDGE_SECRET_HEADER]: OTHER,
				"X-AdTell-Visitor-Ip": FORGED_IP,
			}),
			SECRET,
			VISITOR_IP,
		);
		expect(headers.get(EDGE_SECRET_HEADER)).toBe(SECRET);
		expect(headers.get(VISITOR_IP_HEADER)).toBe(VISITOR_IP);
	});

	it("drops the client's own address headers, in any letter case or repeated", () => {
		const incoming = new Headers();
		for (const name of CLIENT_ADDRESS_HEADERS) {
			incoming.append(name.toUpperCase(), FORGED_IP);
			incoming.append(name, "100.64.0.1");
		}
		const headers = withEdgeSecret(incoming, SECRET, VISITOR_IP);
		for (const name of CLIENT_ADDRESS_HEADERS) {
			expect(headers.has(name), name).toBe(false);
		}
		// Without a secret too: the copy never carries them
		const plain = withEdgeSecret(incoming, undefined, VISITOR_IP);
		for (const name of CLIENT_ADDRESS_HEADERS) {
			expect(plain.has(name), name).toBe(false);
		}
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
		"sets neither header and drops client-sent ones when the configured secret is %s",
		(_case, secret) => {
			const incoming = new Headers({
				[EDGE_SECRET_HEADER]: OTHER,
				[VISITOR_IP_HEADER]: FORGED_IP,
			});
			const headers = withEdgeSecret(incoming, secret, VISITOR_IP);
			expect(headers.has(EDGE_SECRET_HEADER)).toBe(false);
			expect(headers.has(VISITOR_IP_HEADER)).toBe(false);
		},
	);

	it("sets neither header without a visitor address (the API then falls back)", () => {
		const incoming = new Headers({
			[EDGE_SECRET_HEADER]: OTHER,
			[VISITOR_IP_HEADER]: FORGED_IP,
		});
		const headers = withEdgeSecret(incoming, SECRET, undefined);
		expect(headers.has(EDGE_SECRET_HEADER)).toBe(false);
		expect(headers.has(VISITOR_IP_HEADER)).toBe(false);
	});

	it("does not change the incoming headers", () => {
		const incoming = new Headers({
			[EDGE_SECRET_HEADER]: OTHER,
			[VISITOR_IP_HEADER]: FORGED_IP,
			"x-forwarded-for": FORGED_IP,
		});
		withEdgeSecret(incoming, SECRET, VISITOR_IP);
		expect(incoming.get(EDGE_SECRET_HEADER)).toBe(OTHER);
		expect(incoming.get(VISITOR_IP_HEADER)).toBe(FORGED_IP);
		expect(incoming.get("x-forwarded-for")).toBe(FORGED_IP);
	});

	it("sends the visitor's country with the secret and the visitor", () => {
		const headers = withEdgeSecret(new Headers(), SECRET, VISITOR_IP, COUNTRY);
		expect(headers.get(VISITOR_COUNTRY_HEADER)).toBe(COUNTRY);
		expect(headers.get(EDGE_SECRET_HEADER)).toBe(SECRET);
		expect(headers.get(VISITOR_IP_HEADER)).toBe(VISITOR_IP);
	});

	it.each([
		["missing", undefined],
		["empty", ""],
		["lower case", "ua"],
		["three letters", "UKR"],
		["a digit", "U1"],
		["one letter", "U"],
		["not Latin", "УА"],
		["padded", " UA"],
	])(
		"sends no country, but still the secret and the visitor, when the country is %s",
		(_case, country) => {
			const headers = withEdgeSecret(
				new Headers(),
				SECRET,
				VISITOR_IP,
				country,
			);
			expect(headers.has(VISITOR_COUNTRY_HEADER)).toBe(false);
			expect(headers.get(EDGE_SECRET_HEADER)).toBe(SECRET);
			expect(headers.get(VISITOR_IP_HEADER)).toBe(VISITOR_IP);
		},
	);

	it.each([
		["the secret and a country", SECRET, VISITOR_IP, COUNTRY, COUNTRY],
		["the secret and no country", SECRET, VISITOR_IP, undefined, null],
		["no secret and a country", undefined, VISITOR_IP, COUNTRY, null],
		["no secret and no country", undefined, VISITOR_IP, undefined, null],
		["a malformed secret and a country", "short", VISITOR_IP, COUNTRY, null],
		["no visitor address and a country", SECRET, undefined, COUNTRY, null],
	])(
		"never passes a client-sent country on, with %s",
		(_case, secret, ip, country, expected) => {
			const incoming = new Headers();
			incoming.append("X-AdTell-Visitor-Country", FORGED_COUNTRY);
			incoming.append(VISITOR_COUNTRY_HEADER, FORGED_COUNTRY);
			const headers = withEdgeSecret(incoming, secret, ip, country);
			expect(headers.get(VISITOR_COUNTRY_HEADER)).toBe(expected);
		},
	);
});
