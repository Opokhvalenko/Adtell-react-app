/**
 * Checks the security headers of a deployed site against vercel.json: which CSP each kind of
 * path gets (exactly one), HSTS everywhere, Access-Control-Allow-Origin as vercel.json sets it, and
 * the backend's own CSP still arriving on proxied API paths.
 * Manual check after a deploy (preview or production), not part of CI (Node 22.12+):
 *   BASE_URL=https://<frontend> npm run check:headers
 * Optional: BACKEND_COOKIE=<session cookie of a test account> also checks that the line-item
 * form, signed in, gets the backend's nonce policy through the site (the page needs a session;
 * without it the check is skipped and says so). Exits 1 on any problem.
 */
import fs from "node:fs";
import path from "node:path";
import { type HeaderRule, headersForPath } from "../config/vercelHeaders.ts";
import { requiredUrl } from "./env.ts";
import { formPageProblems, policies } from "./headerChecks.ts";

const USAGE = "Usage: BASE_URL=https://<frontend> npm run check:headers";
const ROOT = path.resolve(import.meta.dirname, "..");
const CONFIG = JSON.parse(
	fs.readFileSync(path.join(ROOT, "vercel.json"), "utf8"),
) as { headers?: HeaderRule[] };
const RULES = CONFIG.headers ?? [];
const CSP = "content-security-policy";
const LINE_ITEM = "/create-lineitem";
/** The URL the Create ad page frames. */
const FORM_URL = `${LINE_ITEM}?theme=dark`;
/** The backend's CSP for JSON (API_CSP in its security-headers plugin) starts with this. */
const BACKEND_API_CSP = "default-src 'none'";

const SITE = requiredUrl("BASE_URL", USAGE);

const problems: string[] = [];
const ok = (line: string) => process.stdout.write(`✓ ${line}\n`);
const fail = (line: string) => {
	problems.push(line);
	process.stderr.write(`✗ ${line}\n`);
};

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

async function checkPath(pathname: string): Promise<void> {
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
}

/** The line-item form, signed in, through the site: the backend's nonce policy must arrive. */
async function checkFormPage(): Promise<void> {
	const cookie = process.env.BACKEND_COOKIE;
	if (!cookie) {
		process.stdout.write(
			`- ${FORM_URL} signed-in check skipped: set BACKEND_COOKIE (the page needs a session)\n`,
		);
		return;
	}
	const res = await head(`${SITE}${FORM_URL}`, cookie);
	const found = formPageProblems({
		status: res.status,
		csp: res.headers.get(CSP),
		frameOptions: res.headers.get("x-frame-options"),
	});
	if (found.length === 0) {
		ok(`${FORM_URL}: the backend's nonce policy and SAMEORIGIN, once`);
	}
	for (const problem of found) fail(`${FORM_URL}: ${problem}`);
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
	for (const pathname of paths) await checkPath(pathname);
	await checkFormPage();

	if (problems.length > 0) process.exit(1);
	process.stdout.write(`\nAll header checks passed for ${SITE}\n`);
}

await run();
