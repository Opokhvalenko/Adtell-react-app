// Must stay first: it configures Zod before any schema is built (see zodConfig.ts)
import "@/lib/zodConfig";
import React from "react";
import ReactDOM from "react-dom/client";
import "./tailwind.css";

import { initAnalytics } from "virtual:ads-analytics";
import { QueryClientProvider } from "@tanstack/react-query";
import { markAdsBooted } from "@/lib/ads/boot";
import { adsSwitchedOn } from "@/lib/ads/houseAds";
import { forgetOldAdUid } from "@/lib/ads/oldAdUid";
import { preloadPrebid } from "@/lib/ads/preload";
import { queryClient } from "@/lib/query";
import { initSentry } from "@/lib/sentry";
import { reportError } from "@/reporting/errors";
import App from "./App";
import { ErrorBoundary } from "./reporting/ErrorBoundary";
import "virtual:ads-bridge";

const ENABLE_REPORTING = import.meta.env.VITE_ENABLE_REPORTING === "true";
const ENABLE_ADS = adsSwitchedOn();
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

initSentry();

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

root.render(
	<React.StrictMode>
		<ErrorBoundary>
			<QueryClientProvider client={queryClient}>
				<App />
			</QueryClientProvider>
		</ErrorBoundary>
	</React.StrictMode>,
);

if (import.meta.hot) {
	import.meta.hot.dispose(() => {
		root.unmount();
	});
}
