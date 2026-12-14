import { LoginSchema } from "./schemas";

/** The router state of a sign-in link that fills in the email: the saved page plus the email. */
export type PrefillState = { from?: unknown; email: string };

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/**
 * Adds the email to a sign-in link's state, keeping the saved page (`from`). Router state, not
 * `?email=`: an address lands in logs, analytics and the Referer, this stays in the tab.
 */
export function withPrefillEmail(state: unknown, email: string): PrefillState {
	return isRecord(state) && "from" in state
		? { from: state.from, email }
		: { email };
}

/**
 * The email a sign-in page should start with: only a string that passes the Email field's own
 * rule, trimmed the same way. Anything else in the state is ignored.
 */
export function prefillEmailFrom(state: unknown): string | undefined {
	if (!isRecord(state)) return undefined;
	const parsed = LoginSchema.shape.email.safeParse(state.email);
	return parsed.success ? parsed.data : undefined;
}
