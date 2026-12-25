/**
 * Rules for live response headers. Run by `scripts/check-live-headers.ts`
 * (`npm run check:headers`) and unit-tested on stub answers.
 */

const HTTP_OK = 200;
const REDIRECT_MIN = 300;
const REDIRECT_MAX = 399;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
/** A nonce source with a value; an empty `'nonce-'` protects nothing. */
const NONCE_SOURCE = /^'nonce-[A-Za-z0-9+/_-]+=*'$/;

/** Answers that mean the session cookie was not accepted (sign-in redirect or refusal). */
const isSignedOut = (status: number): boolean =>
	(status >= REDIRECT_MIN && status <= REDIRECT_MAX) ||
	status === HTTP_UNAUTHORIZED ||
	status === HTTP_FORBIDDEN;

/** Several CSP headers arrive joined by commas; CSP values themselves have none. */
export const policies = (value: string | null): string[] =>
	value
		? value
				.split(",")
				.map((p) => p.trim())
				.filter(Boolean)
		: [];

/** The sources of one directive of a policy, or null when the policy lacks it. */
function directive(policy: string, name: string): string[] | null {
	for (const part of policy.split(";")) {
		const [key, ...values] = part.trim().split(/\s+/);
		if (key === name) return values;
	}
	return null;
}

/** What the line-item form page answered through the site, signed in. */
export type FormPageAnswer = {
	status: number;
	csp: string | null;
	frameOptions: string | null;
};

/**
 * The backend's own page policy must reach the visitor: one CSP whose `script-src` carries a
 * nonce and does not allow inline scripts, and X-Frame-Options SAMEORIGIN so the Create ad page
 * can frame it. Gives the problems found; none means the form page is fine.
 */
export function formPageProblems(answer: FormPageAnswer): string[] {
	if (isSignedOut(answer.status)) {
		return [`answered ${answer.status}: is the cookie still valid?`];
	}
	if (answer.status !== HTTP_OK) return [`answered ${answer.status}`];
	const problems: string[] = [];
	const got = policies(answer.csp);
	if (got.length !== 1) {
		problems.push(`expected the backend's CSP once, got ${got.length} CSP`);
	} else {
		const script = directive(got[0], "script-src") ?? [];
		if (script.includes("'unsafe-inline'")) {
			problems.push(`script-src allows 'unsafe-inline': ${got[0]}`);
		}
		if (!script.some((source) => NONCE_SOURCE.test(source))) {
			problems.push(`script-src has no nonce: ${got[0]}`);
		}
	}
	if (answer.frameOptions !== "SAMEORIGIN") {
		problems.push(
			`X-Frame-Options ${answer.frameOptions ?? "absent"}, expected SAMEORIGIN`,
		);
	}
	return problems;
}
