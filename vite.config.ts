import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import type { PluginOption, ProxyOptions } from "vite";
import { defineConfig, loadEnv } from "vite";
import checker from "vite-plugin-checker";
import compression from "vite-plugin-compression";
import inspect from "vite-plugin-inspect";
import svgr from "vite-plugin-svgr";
import { TYPE_CHECKER_OPTIONS } from "./config/typeChecker.ts";
import { isVendorModule } from "./config/vendorChunk.ts";
import { vercelHeadersPreview } from "./config/vercelHeaders.ts";

/* ───────────────────────── virtual:ads-config ────────────────────────── */
function adsVirtualConfig(
	env: Record<string, string>,
	isDev: boolean,
): PluginOption {
	return {
		name: "virtual-ads-config",
		resolveId: (id) => (id === "virtual:ads-config" ? id : null),
		load(id) {
			if (id !== "virtual:ads-config") return null;
			const b = (v?: string) => String(v) === "true";
			const n = (v?: string, d = 0) => Number(v ?? d);
			return `
        export const ENABLE_GAM = ${b(env.VITE_ENABLE_GAM)};
        export const ADS_DEBUG = ${isDev && b(env.VITE_ADS_DEBUG)};
        export const ENABLE_BIDMATIC = ${b(env.VITE_ENABLE_BIDMATIC)};
        export const BIDMATIC_SOURCE = ${n(env.VITE_BIDMATIC_SOURCE)};
        export const BIDMATIC_SPN = ${JSON.stringify(env.VITE_BIDMATIC_SPN ?? "")};
        export const GAM_NETWORK_CALLS = ${b(env.VITE_GAM_NETWORK)};
        export const ENABLE_REPORTING = ${b(env.VITE_ENABLE_REPORTING)};
      `.trim();
		},
	};
}

/* ──────────────────────── virtual:ads-analytics ──────────────────────── */
function analyticsModulePlugin(env: Record<string, string>): PluginOption {
	return {
		name: "virtual-ads-analytics",
		enforce: "pre",
		resolveId: (id) => (id === "virtual:ads-analytics" ? id : null),
		load(id) {
			if (id !== "virtual:ads-analytics") return null;

			const enabled = String(env.VITE_ENABLE_REPORTING || "false") === "true";
			if (!enabled) {
				return `
          export const initAnalytics = async () => {};
          export const track = () => {};
          export default undefined;
        `.trim();
			}

			const file = path.resolve(process.cwd(), "modules/analytics.module.js");
			if (!fs.existsSync(file)) {
				return `
          export const initAnalytics = async () => {};
          export const track = () => {};
          export default undefined;
        `.trim();
			}

			const resolved = file.replace(/\\\\/g, "/");
			return `
        import * as real from ${JSON.stringify(resolved)};
        export const initAnalytics = real.initAnalytics ?? (async () => {});
        export const track = real.track ?? (() => {});
        export default undefined;
      `.trim();
		},
	};
}

/* ────────────────────────── virtual:ads-module ───────────────────────── */
function adsModulePlugin(env: Record<string, string>): PluginOption {
	return {
		name: "virtual-ads-module",
		resolveId: (id) => (id === "virtual:ads-module" ? id : null),
		load(id) {
			if (id !== "virtual:ads-module") return null;

			const mode = String(env.VITE_ADS_MODULE || "").toLowerCase();
			const root = process.cwd();
			const map: Record<string, string> = {
				prebid: path.resolve(root, "modules/prebid.auction.js"),
				google: path.resolve(root, "modules/google.only.js"),
			};
			const file = map[mode];

			if (!file || !fs.existsSync(file)) {
				return `
          export async function initAds() {}
          export async function requestAndDisplay() {}
          export async function refreshAds() {}
          export async function mount() {}
          export async function unmount() {}
          export default undefined;
        `.trim();
			}

			const resolved = file.replace(/\\/g, "/");
			return `
        import * as real from ${JSON.stringify(resolved)};
        export const initAds = real.initAds ?? (async () => {});
        export const requestAndDisplay = real.requestAndDisplay ?? (async () => {});
        export const refreshAds = real.refreshAds ?? (async () => {});
        export const mount = real.mount ?? (async () => {});
        export const unmount = real.unmount ?? (async () => {});
        export default undefined;
      `.trim();
		},
	};
}

/* ───────────────────────── virtual:ads-bridge ────────────────────────── */
function adsBridgePlugin(): PluginOption {
	return {
		name: "virtual-ads-bridge",
		resolveId: (id) => (id === "virtual:ads-bridge" ? id : null),
		load(id) {
			if (id !== "virtual:ads-bridge") return null;
			return `
        (function () {
          const w = window;
          w.__ads = w.__ads || {};
          const bind = (name) => {
            w.__ads[name] = async (...args) => {
              const m = await import('virtual:ads-module');
              const fn = m[name];
              if (typeof fn === 'function') return fn(...args);
            };
          };
          ["initAds","requestAndDisplay","refreshAds","mount","unmount"].forEach(bind);
        })();
        export default undefined;
      `;
		},
	};
}

// ────────────────────────────── Vite ──────────────────────────
export default defineConfig(({ mode }) => {
	const fileEnv = loadEnv(mode, process.cwd(), "");
	const env = { ...(process.env as Record<string, string>), ...fileEnv };
	const isDev = mode !== "production";
	const isAnalyze = env.ANALYZE === "true";
	const isCI = !!env.CI;

	const API_TARGET = env.VITE_API_TARGET || "http://localhost:3000";
	const CLIENT_ORIGIN = env.VITE_APP_ORIGIN || "http://localhost:5173";

	const enableSentry = !!env.VITE_SENTRY_DSN;
	const uploadSourcemaps =
		enableSentry &&
		mode === "production" &&
		env.SENTRY_UPLOAD === "true" &&
		!!env.SENTRY_AUTH_TOKEN;

	const releaseName =
		env.SENTRY_RELEASE ||
		env.VERCEL_GIT_COMMIT_SHA ||
		env.GITHUB_SHA ||
		`build-${Date.now()}`;

	/**
	 * The paths `vercel.json` sends to the backend, so the build behaves the same under
	 * `vite preview`. `vite preview` serves the built `dist/`, whose `/assets` are the app's own.
	 */
	const previewProxy: Record<string, ProxyOptions> = {
		"/api": { target: API_TARGET, changeOrigin: true },
		"/public": { target: API_TARGET, changeOrigin: true },
		"/uploads": { target: API_TARGET, changeOrigin: true },
		"/create-lineitem": { target: API_TARGET, changeOrigin: true },
	};
	/** Development adds the API docs of the local backend. */
	const proxy: Record<string, ProxyOptions> = {
		...previewProxy,
		"/docs": { target: API_TARGET, changeOrigin: true },
	};

	return {
		envPrefix: "VITE_",

		// Only Vercel serves `/_vercel/image`, so only Vercel's own build turns this on. Not read
		// from `.env*` files: `vercel env pull` writes VERCEL=1 into `.env.local`, which would turn
		// it on locally.
		define: {
			"import.meta.env.VITE_IMAGE_OPTIMIZER": JSON.stringify(
				process.env.VERCEL === "1" ? "vercel" : "",
			),
		},

		resolve: {
			alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
		},

		server: {
			port: Number(env.VITE_DEV_PORT || 5173),
			strictPort: true,
			proxy,
			fs: { strict: false },
			origin: CLIENT_ORIGIN,
		},

		preview: { proxy: previewProxy },

		plugins: [
			tailwindcss(),
			// `*.svg?react` → React component (the brand mark in `Logo`)
			svgr(),
			// The debug page exposes the raw auction log: development builds only
			adsVirtualConfig(env, isDev),
			adsModulePlugin(env),
			analyticsModulePlugin(env),
			adsBridgePlugin(),
			react(),
			// `vite preview` (and e2e) serve the production CSP and headers from vercel.json
			vercelHeadersPreview(
				fileURLToPath(new URL("./vercel.json", import.meta.url)),
			),
			checker(TYPE_CHECKER_OPTIONS),
			mode === "production" &&
				compression({
					algorithm: "brotliCompress",
					ext: ".br",
					deleteOriginFile: false,
				}),
			isDev && inspect(),
			isAnalyze &&
				visualizer({
					filename: "stats.html",
					template: "treemap",
					gzipSize: true,
					brotliSize: true,
					open: !isCI,
				}),
			uploadSourcemaps &&
				sentryVitePlugin({
					org: env.SENTRY_ORG,
					project: env.SENTRY_PROJECT,
					authToken: env.SENTRY_AUTH_TOKEN,
					// Not written into the chunks: it would rename the vendor chunk on every deploy.
					// Sentry matches the maps by debug ID.
					release: { name: releaseName, inject: false },
					telemetry: false,
					// A failed upload only logs (the deploy goes on, stacks stay minified); the maps
					// are still deleted, and a failed delete stops the build: none reach the host
					sourcemaps: {
						assets: "./dist/**",
						// The host must never serve the maps: they expose the source.
						// `true` deletes every map the build emitted (they exist only in upload builds)
						delete: true,
					},
				}),
		].filter(Boolean) as PluginOption[],

		build: {
			target: "es2022",
			// Maps only when they go to Sentry; otherwise Vercel would publish them
			sourcemap: uploadSourcemaps ? "hidden" : false,
			minify: "terser",
			// No console output in production; uncaught errors still reach Sentry via its global handlers
			terserOptions: { compress: { drop_console: true, drop_debugger: true } },
			chunkSizeWarningLimit: 1000,
			rolldownOptions: {
				output: {
					// React, React DOM and React Router in one long-cached chunk; see config/vendorChunk.ts
					codeSplitting: { groups: [{ name: "vendor", test: isVendorModule }] },
				},
			},
		},
	};
});
