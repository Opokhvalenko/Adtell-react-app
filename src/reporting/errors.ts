import { captureException } from "@/lib/sentry";

type Extra = Record<string, unknown>;

/**
 * Sends an error to Sentry. Without a DSN Sentry is not initialised and this is a no-op.
 * Sensitive fields in `extra` are removed by `scrubEvent` in Sentry's `beforeSend`.
 */
export function reportError(err: unknown, extra: Extra = {}): void {
	if (import.meta.env.DEV) {
		console.error("[app:error]", err, extra);
	}
	try {
		captureException(err, { extra });
	} catch {
		// Reporting must never break the page that is already handling an error
	}
}

export async function tryOrThrow<T>(
	label: string,
	fn: () => Promise<T>,
): Promise<T> {
	try {
		return await fn();
	} catch (err) {
		reportError(err, { where: label });
		throw err;
	}
}

export function trySyncOrThrow<T>(label: string, fn: () => T): T {
	try {
		return fn();
	} catch (err) {
		reportError(err, { where: label });
		throw err;
	}
}
