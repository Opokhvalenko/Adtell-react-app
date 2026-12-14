/**
 * Checks the security headers of a deployed site against vercel.json: which CSP each kind of
 * path gets (exactly one), HSTS everywhere, Access-Control-Allow-Origin as vercel.json sets it, and
 * the backend's own CSP still arriving on proxied API paths.
 * Manual check after a deploy (preview or production), not part of CI (Node 22.12+):
 *   BASE_URL=https://<frontend> npm run check:headers
 * Optional: BACKEND_COOKIE=<session cookie of a test account> also compares the line-item form's
 * CSP on the site with the backend's own one (the page needs a session; without it the
 * comparison is skipped and says so). Exits 1 on any problem.
 */
import fs from "node:fs";
import path from "node:path";
import { type HeaderRule, headersForPath } from "../config/vercelHeaders.ts";
import { requiredUrl } from "./env.ts";

const USAGE = "Usage: BASE_URL=https://<frontend> npm run check:headers";
const ROOT = path.resolve(import.meta.dirname, "..");
const CONFIG = JSON.parse(
	fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"),
) as {
	headers?: HeaderRule[];
	rewrites?: Array<{ source: string; destination: string }>;
};
const RULES = CONFIG.headers ?? [];
const CSP = "content-security-policy";
const LINE_ITEM = "/create-lineitem";
const HTTP_OK = 200;
/** The backend's CSP for JSON (API_CSP in its security-headers plugin) starts with this. */
const BACKEND_API_CSP = "default-src 'none'";

const SITE = requiredUrl("BASE_URL", USAGE);
const BACKEND = new URL(
	CONFIG.rewrites?.find((r) => r.source === LINE_ITEM)?.destination ?? SITE,
).origin;

const problems: string[] = [];
const ok = (line: string) => process.stdout.write(`✓ ${line}\n`);
const fail = (line: string) => {
	problems.push(line);
	process.stderr.write(`✗ ${line}\n`);
};

/** Several CSP headers arrive joined by commas; CSP values themselves have none. */
const policies = (value: string | null): string[] =>
	value
		? value
				.split(",")
				.map((p) => p.trim())
				.filter(Boolean)
		: [];

async function head(url: string, cookie?: string): Promise<Response> {
	return fetch(url, {
		redirect: "manual",
		headers: cookie ? { cookie } : {},
	});
}

/** A built asset named in the live shell, so the asset rule is checked on a real file. */
async function realAsset(): Promise<string | null> {
	const html = await (await fetch(`${SITE}/`)).text();
	return html.match(/\/assets\/[^"']+\.js/)?.[0] ?? null;
}

async function checkPath(pathname: string): Promise<string | undefined> {
	const res = await head(`${SITE}${pathname}`);
	const got = policies(res.headers.get(CSP));
	const wanted = headersForPath(RULES, pathname);
	const want = wanted.get("Content-Security-Policy");
	const label = `${pathname} (${res.status})`;

	if (want !== undefined) {
		if (got.length === 1 && got[0] === want)
			ok(`${label}: the vercel.json CSP, once`);
		else
			fail(
				`${label}: expected the vercel.json CSP once, got ${got.length}: ${got.join(" | ")}`,
			);
	} else if (got.length === 1 && got[0].startsWith(BACKEND_API_CSP)) {
		ok(`${label}: the backend's own CSP, once`);
	} else {
		fail(
			`${label}: expected the backend's CSP once, got ${got.length}: ${got.join(" | ")}`,
		);
	}

	if (res.headers.get("strict-transport-security")) ok(`${label}: HSTS`);
	else fail(`${label}: no Strict-Transport-Security`);

	// The site's own files: exactly what vercel.json sets (Vercel's default would be `*`).
	// Proxied paths: nothing from the site; this request sends no Origin, so the backend sends none.
	const acao = res.headers.get("access-control-allow-origin");
	const wantAcao = wanted.get("Access-Control-Allow-Origin") ?? null;
	if (acao === wantAcao) {
		ok(`${label}: Access-Control-Allow-Origin ${acao ?? "absent"}`);
	} else if (wantAcao === null) {
		fail(
			`${label}: Access-Control-Allow-Origin ${acao} on a proxied path: vercel.json sets none, so the backend sent it (or a site rule leaked)`,
		);
	} else {
		fail(`${label}: Access-Control-Allow-Origin ${acao}, expected ${wantAcao}`);
	}
	return got[0];
}

/** The site's copy of the line-item policy against the backend's own header (needs a session). */
async function checkLineItemDrift(siteCsp: string | undefined): Promise<void> {
	const cookie = process.env.BACKEND_COOKIE;
	if (!cookie) {
		process.stdout.write(
			`- ${LINE_ITEM} drift check skipped: set BACKEND_COOKIE (the page needs a session)\n`,
		);
		return;
	}
	const res = await head(`${BACKEND}${LINE_ITEM}`, cookie);
	const backendCsp = policies(res.headers.get(CSP))[0];
	if (res.status !== HTTP_OK) {
		fail(
			`${LINE_ITEM} on the backend answered ${res.status}: is the cookie still valid?`,
		);
	} else if (backendCsp === siteCsp) {
		ok(`${LINE_ITEM}: the site's copy equals the backend's own CSP`);
	} else {
		fail(`${LINE_ITEM}: the site sends ${siteCsp}, the backend ${backendCsp}`);
	}
}

async function run(): Promise<void> {
	const asset = await realAsset();
	if (!asset) fail("no /assets/*.js in the live shell");
	const paths = [
		"/",
		"/login",
		"/ad-frame.html",
		// not the ad frame: they must get the app policy
		"/AD-FRAME.HTML",
		"/ad-frame.html/",
		LINE_ITEM,
		"/api/health",
		// proxied bare and trailing-slash forms: a leaked site rule would show here
		"/api",
		"/api/",
		"/public",
		"/public/",
		`${LINE_ITEM}/`,
		// proxied to the backend as well: its own CSP must arrive (a 404 there is fine)
		"/public/missing.css",
		// not proxied on Vercel: the app policy
		"/uploads/missing.png",
		...(asset ? [asset] : []),
	];
	let lineItemCsp: string | undefined;
	for (const pathname of paths) {
		const csp = await checkPath(pathname);
		if (pathname === LINE_ITEM) lineItemCsp = csp;
	}
	await checkLineItemDrift(lineItemCsp);

	if (problems.length > 0) process.exit(1);
	process.stdout.write(`\nAll header checks passed for ${SITE}\n`);
}

await run();
