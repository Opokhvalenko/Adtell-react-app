import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against the production build served by `vite preview`, with every backend
 * call answered by `e2e/fixtures.ts`. Build first with `npm run test:e2e:build`: the build is a
 * separate step so `vite build` never eats the web server's start-up timeout.
 */
const PORT = 4174;
const BASE_URL = `http://localhost:${PORT}`;
const SERVER_START_MS = 120_000;
const CI = Boolean(process.env.CI);

export default defineConfig({
	testDir: "e2e",
	testMatch: "**/*.spec.ts",
	forbidOnly: CI,
	retries: CI ? 1 : 0,
	reporter: CI ? [["list"], ["html", { open: "never" }]] : "list",
	use: {
		baseURL: BASE_URL,
		trace: "on-first-retry",
		// Requests of a service worker would bypass the network fixture
		serviceWorkers: "block",
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
	webServer: {
		// Port 4174 and strictPort: a stale local preview on the default 4173 is never reused
		command: `npm run preview -- --port ${PORT} --strictPort`,
		url: BASE_URL,
		timeout: SERVER_START_MS,
		reuseExistingServer: false,
		// The preview proxy forwards `/api` to this dead address: a request that slips past the
		// mocks fails instead of reaching a real backend
		env: { VITE_API_TARGET: "http://127.0.0.1:9" },
	},
});
