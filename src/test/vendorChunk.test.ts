import { describe, expect, it } from "vitest";
import { isVendorModule, VENDOR_PACKAGES } from "../../config/vendorChunk.ts";

/** Module ids as the bundler sees them: POSIX, Windows and pnpm layouts. */
function idsFor(pkg: string, file: string): string[] {
	return [
		`/repo/node_modules/${pkg}/${file}`,
		`C:\\repo\\node_modules\\${pkg.replace("/", "\\")}\\${file}`,
		`/repo/node_modules/.pnpm/${pkg.replace("/", "+")}@1.0.0/node_modules/${pkg}/${file}`,
	];
}

describe("isVendorModule", () => {
	it.each([
		["react", "index.js"],
		["react", "jsx-runtime.js"],
		["react-dom", "client.js"],
		["react-dom", "cjs/react-dom-client.production.js"],
		["react-router", "dist/production/index.mjs"],
		["react-router-dom", "dist/index.mjs"],
		["scheduler", "index.js"],
		["cookie", "dist/index.js"],
		["set-cookie-parser", "lib/set-cookie.js"],
	])("puts %s/%s into the vendor chunk", (pkg, file) => {
		for (const id of idsFor(pkg, file)) expect(isVendorModule(id)).toBe(true);
	});

	it.each([
		// Names that start like a vendor package but are other packages
		["react-hook-form", "dist/index.esm.mjs"],
		["react-is", "index.js"],
		["react-dom-extra", "index.js"],
		["@tanstack/react-query", "build/modern/index.js"],
		["@types/react", "index.d.ts"],
		["recharts", "es6/index.js"],
		["cookie-es", "dist/index.mjs"],
	])("leaves %s/%s out of the vendor chunk", (pkg, file) => {
		for (const id of idsFor(pkg, file)) expect(isVendorModule(id)).toBe(false);
	});

	it("leaves app code and virtual modules out, even with vendor names in the path", () => {
		expect(isVendorModule("/repo/src/react/index.ts")).toBe(false);
		expect(isVendorModule("/repo/src/features/react-dom/Root.tsx")).toBe(false);
		expect(isVendorModule("\0virtual:ads-module")).toBe(false);
		expect(isVendorModule("")).toBe(false);
	});

	it("matches the package folder, not a scope with the same last name", () => {
		expect(isVendorModule("/repo/node_modules/@acme/react/index.js")).toBe(
			false,
		);
		// A copy nested under another package is still React
		expect(
			isVendorModule("/repo/node_modules/foo/node_modules/react/index.js"),
		).toBe(true);
		// Dev-server ids may carry a query
		expect(isVendorModule("/repo/node_modules/react/index.js?v=1a2b")).toBe(
			true,
		);
	});

	it("lists every package it matches", () => {
		expect([...VENDOR_PACKAGES].sort()).toEqual([
			"cookie",
			"react",
			"react-dom",
			"react-router",
			"react-router-dom",
			"scheduler",
			"set-cookie-parser",
		]);
	});
});
