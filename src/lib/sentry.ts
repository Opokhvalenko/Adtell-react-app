import * as Sentry from "@sentry/react";
import { scrubEvent } from "./sentryScrub";

const APP_VERSION = import.meta.env.VITE_APP_VERSION || "1.0.0";
const BROWSER_EXTENSION_URLS = [
	/^chrome-extension:\/\//,
	/^moz-extension:\/\//,
	/^safari-(web-)?extension:\/\//,
];

/** Name of the Sentry 11 default integration that adds `contexts.culture` */
const CULTURE_CONTEXT = "CultureContext";
/** Name of the default integration that sends a session on every page load once the page has a release */
const BROWSER_SESSION = "BrowserSession";
/** Default integrations left out: Privacy names only error reports, and no language or time zone */
const DROPPED_INTEGRATIONS = new Set([CULTURE_CONTEXT, BROWSER_SESSION]);

/** Everything `initSentry` passes to `Sentry.init`; exported so tests run the real SDK with it. */
export function sentryOptions(dsn: string): Sentry.BrowserOptions {
	return {
		dsn,
		environment: import.meta.env.MODE || "development",
		debug: import.meta.env.MODE === "development",
		// Sentry 11 collects all of these by default. Privacy promises no IP and no cookies,
		// and that the report keeps the browser and system (from User-Agent).
		dataCollection: {
			userInfo: false,
			cookies: false,
			httpHeaders: { request: { allow: ["User-Agent"] }, response: false },
			httpBodies: [],
			urlQueryParams: false,
		},
		integrations: (defaults) =>
			defaults.filter(
				(integration) => !DROPPED_INTEGRATIONS.has(integration.name),
			),
		// Errors from browser extensions are not ours
		denyUrls: BROWSER_EXTENSION_URLS,
		// Also scrubs breadcrumbs. No session replay: it would record what users type.
		// No tracing either: transactions would need their own beforeSendTransaction scrub.
		beforeSend: scrubEvent,
		initialScope: { tags: { component: "frontend", version: APP_VERSION } },
	};
}

export function initSentry() {
	const dsn = import.meta.env.VITE_SENTRY_DSN;
	// Without a DSN there is nowhere to send events
	if (!dsn) return;

	Sentry.init(sentryOptions(dsn));

	Sentry.setTag("service", "adtell-frontend");
}

export const captureException = Sentry.captureException;
// No setUser on purpose: reports carry no user id or email

export const SentryErrorBoundary = Sentry.ErrorBoundary;
export const withProfiler = Sentry.withProfiler;
