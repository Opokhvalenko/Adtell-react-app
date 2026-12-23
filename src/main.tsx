// Must stay first: it configures Zod before any schema is built (see zodConfig.ts)
import "@/lib/zodConfig";
import React from "react";
import ReactDOM from "react-dom/client";
import "./tailwind.css";

import { initAnalytics } from "virtual:ads-analytics";
import { QueryClientProvider } from "@tanstack/react-query";
import { markAdsBooted } from "@/lib/ads/boot";
import { forgetOldAdUid } from "@/lib/ads/oldAdUid";
import { preloadPrebid } from "@/lib/ads/preload";
import { queryClient } from "@/lib/query";
import { initSentry, SentryErrorBoundary, withProfiler } from "@/lib/sentry";
import { reportError } from "@/reporting/errors";
import App from "./App";
import { ErrorScreen } from "./components/ErrorScreen";
import { ErrorBoundary } from "./reporting/ErrorBoundary";
import "virtual:ads-bridge";

const ENABLE_REPORTING = import.meta.env.VITE_ENABLE_REPORTING === "true";
const ENABLE_ADS = (import.meta.env.VITE_ENABLE_ADS ?? "true") === "true";
/** The ad module of this build is the Prebid one (vite.config.ts, `virtual:ads-module`). */
const USES_PREBID =
	(import.meta.env.VITE_ADS_MODULE ?? "").toLowerCase() === "prebid";

function scheduleIdle(fn: () => void, timeout = 1500) {
	if ("requestIdleCallback" in window) {
		window.requestIdleCallback?.(fn, { timeout });
		return;
	}
	const run = () => setTimeout(fn, 0);
	document.readyState === "complete"
		? run()
		: window.addEventListener("load", run, { once: true });
}

async function afterNextPaints(times = 2): Promise<void> {
	for (let i = 0; i < times; i++) {
		await new Promise<void>((r) => requestAnimationFrame(() => r()));
	}
}

async function whenVisible(): Promise<void> {
	if (document.visibilityState !== "hidden") return;
	await new Promise<void>((resolve) => {
		const on = () => {
			if (document.visibilityState === "visible") {
				document.removeEventListener("visibilitychange", on);
				resolve();
			}
		};
		document.addEventListener("visibilitychange", on);
	});
}

try {
	initSentry();
} catch (e: unknown) {
	// Error reporting itself failed to start, so there is nowhere to report this but the dev console
	if (import.meta.env.DEV) console.warn("[sentry] init skipped:", e);
}

if (ENABLE_REPORTING) {
	void initAnalytics();
}

forgetOldAdUid();

if (ENABLE_ADS && USES_PREBID) preloadPrebid(document);

scheduleIdle(() => {
	(async () => {
		if (!ENABLE_ADS) return;
		try {
			await whenVisible();
			const mod = await import("virtual:ads-module");
			await afterNextPaints(2);
			await mod.initAds?.();
		} catch (err) {
			reportError(err, { where: "bootstrap:ads-module" });
		} finally {
			// Even after a failed boot: a later slot change asks again (the bridge re-imports)
			markAdsBooted();
		}
	})();
});

const rootEl = document.getElementById("root");
if (!rootEl) throw new Error("Root element #root not found");

const root = ReactDOM.createRoot(rootEl);
const AppWithProfiler = withProfiler(App, { name: "root" });

root.render(
	<React.StrictMode>
		{/* Last resort, only if the inner ErrorBoundary itself fails: the same fixed screen */}
		<SentryErrorBoundary fallback={<ErrorScreen />}>
			<ErrorBoundary>
				<QueryClientProvider client={queryClient}>
					<AppWithProfiler />
				</QueryClientProvider>
			</ErrorBoundary>
		</SentryErrorBoundary>
	</React.StrictMode>,
);

if (import.meta.hot) {
	import.meta.hot.dispose(() => {
		root.unmount();
	});
}
