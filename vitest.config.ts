import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import svgr from "vite-plugin-svgr";
import { defineConfig } from "vitest/config";

export default defineConfig({
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),

			"virtual:ads-config": fileURLToPath(
				new URL("./src/test/mocks/virtual-ads-config.ts", import.meta.url),
			),
			"virtual:ads-module": fileURLToPath(
				new URL("./src/test/mocks/virtual-ads-module.ts", import.meta.url),
			),
			"virtual:ads-bridge": fileURLToPath(
				new URL("./src/test/mocks/virtual-ads-bridge.ts", import.meta.url),
			),
			"virtual:ads-analytics": fileURLToPath(
				new URL("./src/test/mocks/virtual-ads-analytics.ts", import.meta.url),
			),
		},
	},
	// svgr as in vite.config.ts, so tests render the real SVG components
	plugins: [react(), svgr()],
	test: {
		environment: "jsdom",
		// Explicit: the TZ pin in src/test/setup.ts needs a real process per worker
		pool: "forks",
		globals: true,
		setupFiles: "src/test/setup.ts",
		// CI has no .env, so the tests set the ad module themselves
		env: { VITE_ADS_MODULE: "prebid" },
		// A page test waits several times in a row (findBy / waitFor, 3 s each in setup.ts). On a
		// busy machine two slow waits can pass Vitest's 5 s default; setup.test.ts fails if there is
		// no room for several.
		testTimeout: 15_000,
		include: ["src/**/*.{test,spec}.{ts,tsx,js,jsx}"],
		exclude: ["e2e/**", "node_modules/**"],
		coverage: {
			provider: "v8",
			reporter: ["text-summary", "html"],
			reportsDirectory: "coverage",
			include: ["src/**/*.{ts,tsx}", "modules/**/*.js"],
			exclude: [
				// The GAM-only ad module: this build uses the Prebid one (VITE_ADS_MODULE=prebid)
				"modules/google.only.js",
				// Bootstrap: covered by the e2e suite
				"src/main.tsx",
				"src/**/*.{test,spec}.{ts,tsx}",
				"src/**/*.d.ts",
				"src/test/**",
				// Test helper, not app code
				"src/features/ads/adsTestUtils.ts",
			],
			// A ratchet, not a goal: about 5 points under the 23.12.2026 result (statements 94.07,
			// branches 88.71, functions 95.22, lines 95.40). Raise it when coverage grows.
			thresholds: { statements: 88, branches: 83, functions: 90, lines: 90 },
		},
		watch: false,
		reporters: "dot",
	},
});
