import * as Sentry from "@sentry/react";
import { scrubEvent } from "./sentryScrub";

const APP_VERSION = import.meta.env.VITE_APP_VERSION || "1.0.0";
const BROWSER_EXTENSION_URLS = [
	/^chrome-extension:\/\//,
	/^moz-extension:\/\//,
	/^safari-(web-)?extension:\/\//,
];

export function initSentry() {
	// Without a DSN there is nowhere to send events
	if (!import.meta.env.VITE_SENTRY_DSN) return;

	Sentry.init({
		dsn: import.meta.env.VITE_SENTRY_DSN,
		environment: import.meta.env.MODE || "development",
		debug: import.meta.env.MODE === "development",
		// No IP, cookies or user data from the SDK; scrubEvent removes the rest
		sendDefaultPii: false,
		// Errors from browser extensions are not ours
		denyUrls: BROWSER_EXTENSION_URLS,
		// Also scrubs breadcrumbs. No session replay: it would record what users type.
		// No tracing either: transactions would need their own beforeSendTransaction scrub.
		beforeSend: scrubEvent,
		initialScope: { tags: { component: "frontend", version: APP_VERSION } },
	});

	Sentry.setTag("service", "adtell-frontend");
}

export const captureException = Sentry.captureException;
// No setUser on purpose: release-health sessions send user.id/email without beforeSend

export const SentryErrorBoundary = Sentry.ErrorBoundary;
export const withProfiler = Sentry.withProfiler;
