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
		include: ["src/**/*.{test,spec}.{ts,tsx,js,jsx}"],
		exclude: ["e2e/**", "node_modules/**"],
		coverage: {
			provider: "v8",
			reporter: ["text-summary", "html"],
			reportsDirectory: "coverage",
			include: ["src/**/*.{ts,tsx}", "modules/**/*.js"],
			exclude: [
				// The GAM-only ad module: GAM is off in portfolio mode
				"modules/google.only.js",
				// Bootstrap: covered by the e2e suite
				"src/main.tsx",
				"src/**/*.{test,spec}.{ts,tsx}",
				"src/**/*.d.ts",
				"src/test/**",
				// Test helper, not app code
				"src/features/ads/adsTestUtils.ts",
			],
			// A ratchet, not a goal: 5 points under the 09.12.2026 result (statements 80.72,
			// branches 71.32, functions 74.75, lines 82.54). Raise it when coverage grows.
			thresholds: { statements: 75, branches: 66, functions: 69, lines: 77 },
		},
		watch: false,
		reporters: "dot",
	},
});
