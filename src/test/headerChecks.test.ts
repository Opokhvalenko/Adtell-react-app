// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	type FormPageAnswer,
	formPageProblems,
	policies,
} from "../../scripts/headerChecks.ts";

/** The backend's pageCsp (addtell-parser backend/src/plugins/security-headers.plugin.ts). */
const NONCE_CSP =
	"default-src 'self'; script-src 'self' 'nonce-abc123'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; upgrade-insecure-requests";
/** A policy that allows inline scripts and has no nonce. */
const INLINE_CSP = NONCE_CSP.replace("'nonce-abc123'", "'unsafe-inline'");

const answer = (over: Partial<FormPageAnswer> = {}): FormPageAnswer => ({
	status: 200,
	csp: NONCE_CSP,
	frameOptions: "SAMEORIGIN",
	...over,
});

describe("policies", () => {
	it("splits headers Fetch joined with commas", () => {
		expect(policies("a 'self', b 'none'")).toEqual(["a 'self'", "b 'none'"]);
	});

	it("gives none for a missing header", () => {
		expect(policies(null)).toEqual([]);
	});
});

describe("formPageProblems (the line-item form through the site, signed in)", () => {
	it("passes the backend's nonce policy, though its style-src allows inline styles", () => {
		expect(formPageProblems(answer())).toEqual([]);
	});

	it("fails when script-src allows inline scripts", () => {
		expect(formPageProblems(answer({ csp: INLINE_CSP }))).toEqual([
			expect.stringContaining("'unsafe-inline'"),
			expect.stringContaining("nonce"),
		]);
	});

	it("fails when script-src has a nonce and also 'unsafe-inline'", () => {
		const both = NONCE_CSP.replace(
			"'nonce-abc123'",
			"'nonce-abc123' 'unsafe-inline'",
		);
		expect(formPageProblems(answer({ csp: both }))).toEqual([
			expect.stringContaining("'unsafe-inline'"),
		]);
	});

	it("fails on two policies (a site copy stacked on the backend's)", () => {
		expect(
			formPageProblems(answer({ csp: `${NONCE_CSP}, ${INLINE_CSP}` })),
		).toEqual([expect.stringContaining("2 CSP")]);
	});

	it("fails with no policy at all", () => {
		expect(formPageProblems(answer({ csp: null }))).toEqual([
			expect.stringContaining("0 CSP"),
		]);
	});

	it("fails when the policy has no script-src (nothing to carry the nonce)", () => {
		const none = NONCE_CSP.replace("script-src 'self' 'nonce-abc123'; ", "");
		expect(formPageProblems(answer({ csp: none }))).toEqual([
			expect.stringContaining("nonce"),
		]);
	});

	it.each([null, "DENY"])(
		"fails when X-Frame-Options is %s (Create ad could not frame the form)",
		(frameOptions) => {
			expect(formPageProblems(answer({ frameOptions }))).toEqual([
				expect.stringContaining("X-Frame-Options"),
			]);
		},
	);

	it.each([302, 401, 403])(
		"fails on %s, asking about the cookie, and checks nothing else",
		(status) => {
			expect(
				formPageProblems(answer({ status, csp: null, frameOptions: null })),
			).toEqual([expect.stringContaining("is the cookie still valid?")]);
		},
	);

	it.each([404, 503])(
		"fails on %s without blaming the cookie (a sleeping backend answers 503)",
		(status) => {
			expect(
				formPageProblems(answer({ status, csp: null, frameOptions: null })),
			).toEqual([`answered ${status}`]);
		},
	);

	it("passes a base64 nonce, as the backend makes it (randomBytes → base64)", () => {
		const base64 = NONCE_CSP.replace("'nonce-abc123'", "'nonce-q+7/Zk0=='");
		expect(formPageProblems(answer({ csp: base64 }))).toEqual([]);
	});

	it("fails on an empty nonce", () => {
		const empty = NONCE_CSP.replace("'nonce-abc123'", "'nonce-'");
		expect(formPageProblems(answer({ csp: empty }))).toEqual([
			expect.stringContaining("nonce"),
		]);
	});
});
