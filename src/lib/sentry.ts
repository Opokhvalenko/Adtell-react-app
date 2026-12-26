// Types only: the SDK itself loads after the page, from ./errorSdk
import type {
	BrowserOptions,
	captureException as sdkCapture,
} from "@sentry/react";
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
export function sentryOptions(dsn: string): BrowserOptions {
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

/**
 * How long after the window `load` event the SDK is fetched. At `load` a story page can still wait
 * for its article from the API, and the SDK download competed with it: story LCP got worse.
 * Three seconds later both Home and the story were faster than with the SDK at startup.
 */
export const SDK_START_DELAY_MS = 3_000;
/**
 * The SDK starts by then even without `load`: `load` waits for pictures, ads and Prebid, and one
 * request that hangs must not keep the queued errors in the tab for good.
 */
export const SDK_LOAD_DEADLINE_MS = 10_000;
/** In a crash loop the first errors usually show the cause, and the queue must not grow without end. */
export const MAX_QUEUED_ERRORS = 20;

type CaptureHint = Parameters<typeof sdkCapture>[1];
type ErrorSdk = typeof import("./errorSdk");
type QueuedError = { error: unknown; hint: CaptureHint };

/** `off`: no DSN or the SDK failed to start; `waiting`/`loading`: errors are queued. */
let state: "off" | "waiting" | "loading" | "ready" = "off";
let sdk: ErrorSdk | undefined;
const queue: QueuedError[] = [];

function queueError(error: unknown, hint: CaptureHint): void {
	if (queue.length < MAX_QUEUED_ERRORS) queue.push({ error, hint });
}

// Until the SDK installs its own handlers, these catch what nobody else reports. Bubbling, not
// capture: a picture or script that fails to load fires a non-bubbling `error`, ignored as before.
function onUncaughtError(event: ErrorEvent): void {
	captureException(event.error ?? event.message, {
		mechanism: { handled: false, type: "onerror" },
	});
}

function onUnhandledRejection(event: PromiseRejectionEvent): void {
	captureException(event.reason, {
		mechanism: { handled: false, type: "onunhandledrejection" },
	});
}

function removeEarlyListeners(): void {
	window.removeEventListener("error", onUncaughtError);
	window.removeEventListener("unhandledrejection", onUnhandledRejection);
}

function startSdk(dsn: string): void {
	if (state !== "waiting") return;
	state = "loading";
	import("./errorSdk")
		.then((loaded) => {
			loaded.init(sentryOptions(dsn));
			loaded.setTag("service", "adtell-frontend");
			// In the same task as init, so no error is caught both by us and by the SDK
			removeEarlyListeners();
			for (const { error, hint } of queue.splice(0)) {
				loaded.captureException(error, hint);
			}
			sdk = loaded;
			state = "ready";
		})
		.catch((e: unknown) => {
			state = "off";
			removeEarlyListeners();
			queue.length = 0;
			// Error reporting itself failed, so there is nowhere to report this but the dev console
			if (import.meta.env.DEV) console.warn("[sentry] init skipped:", e);
		});
}

/** Queues errors at once and loads the SDK after the page, so it is not part of the startup JS. */
export function initSentry(): void {
	const dsn = import.meta.env.VITE_SENTRY_DSN;
	// Without a DSN there is nowhere to send events
	if (!dsn) return;

	state = "waiting";
	window.addEventListener("error", onUncaughtError);
	window.addEventListener("unhandledrejection", onUnhandledRejection);
	const start = (): void => startSdk(dsn);
	const startAfterDelay = (): void => {
		setTimeout(start, SDK_START_DELAY_MS);
	};
	setTimeout(start, SDK_LOAD_DEADLINE_MS);
	if (document.readyState === "complete") startAfterDelay();
	else window.addEventListener("load", startAfterDelay, { once: true });
}

/** Sends an error once the SDK is ready, queues it before that, and does nothing without a DSN. */
export function captureException(error: unknown, hint?: CaptureHint): void {
	if (state === "ready") sdk?.captureException(error, hint);
	else if (state !== "off") queueError(error, hint);
}
// No setUser on purpose: reports carry no user id or email
