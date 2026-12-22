import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BUNDLE_PATH } from "./prebidBundleFile";

const DOC_PATH = resolve(__dirname, "../../docs/ads/PREBID_BUNDLE.md");
const DOC_HINT =
	"public/prebid/prebid.js changed: update docs/ads/PREBID_BUNDLE.md";

/** Upper bound for the vendored bundle; the committed one is about 254 kB. */
const MAX_BUNDLE_BYTES = 400 * 1024;
/** Prebid writes its header comment at the very start of the file. */
const HEADER_SCAN_CHARS = 2000;
const CUSTOM_ADAPTERS = [
	"adtelligentBidAdapter",
	"bidmaticBidAdapter",
	"pokhvalenkoBidAdapter",
] as const;
/**
 * Log messages of the fork's modules/debugging/debugging.js. Minification renames identifiers
 * (such as bidInterceptor) but keeps strings, so these show whether the module's code is in the
 * bundle. Two of them, so one reworded message in a fork update does not hide the module; after a
 * fork update check that both are still in debugging.js.
 */
const DEBUGGING_MODULE_MARKERS = [
	"Debug overrides",
	"debugging configuration will not persist",
] as const;

type BundleHeader = {
	version: string;
	updated: string;
	modules: string[];
};

function splitModules(line: string): string[] {
	return line
		.split(",")
		.map((m) => m.trim())
		.filter(Boolean);
}

/** Reads the `/* prebid.js vX ... *\/` banner that `gulp build` puts on top of the bundle. */
function parseBundleHeader(source: string): BundleHeader | null {
	const head = source.slice(0, HEADER_SCAN_CHARS);
	const version = /^\/\* prebid\.js v(\S+)/.exec(head)?.[1];
	const updated = /^Updated: (\S+)/m.exec(head)?.[1];
	const modules = /^Modules: ([^*\n]+)/m.exec(head)?.[1];
	if (!version || !updated || !modules) return null;
	return { version, updated, modules: splitModules(modules) };
}

type DocRecord = {
	version: string;
	size: number;
	sha256: string;
	modules: string[];
};

function tableValue(doc: string, field: string): string | undefined {
	// Cells may be padded to one width (the formatter aligns Markdown tables)
	const row = new RegExp(`^\\| ${field} +\\| (.+?) *\\|$`, "m").exec(doc);
	return row?.[1].replace(/`/g, "").trim();
}

function parseDoc(doc: string): DocRecord {
	return {
		version: tableValue(doc, "Prebid version") ?? "",
		size: Number(tableValue(doc, "Size")?.split(" ")[0]),
		sha256: tableValue(doc, "SHA-256") ?? "",
		modules: splitModules(/^Modules: (.+)$/m.exec(doc)?.[1] ?? ""),
	};
}

describe("parseBundleHeader", () => {
	it("reads a pre-release version, the date and every module", () => {
		const modules = Array.from({ length: 12 }, (_, i) => `module${i}`);
		const header = parseBundleHeader(
			`/* prebid.js v10.11.0-pre\nUpdated: 2025-10-18\nModules: ${modules.join(", ")} */\n(function(){})();`,
		);
		expect(header).toEqual({
			version: "10.11.0-pre",
			updated: "2025-10-18",
			modules,
		});
	});

	it("returns null for a file without the banner", () => {
		expect(parseBundleHeader("(function(){})();")).toBeNull();
	});

	it("returns null when the banner has no module list", () => {
		expect(
			parseBundleHeader("/* prebid.js v10.11.0\nUpdated: 2025-10-18 */"),
		).toBeNull();
	});
});

describe("parseDoc", () => {
	const expected: DocRecord = {
		version: "10.11.0-pre",
		size: 271520,
		sha256: "abc123",
		modules: ["a", "b"],
	};

	it("reads a table without padding", () => {
		const doc = [
			"| Field | Value |",
			"|---|---|",
			"| Prebid version | `10.11.0-pre` |",
			"| Size | 271520 bytes |",
			"| SHA-256 | `abc123` |",
			"",
			"Modules: a, b",
		].join("\n");
		expect(parseDoc(doc)).toEqual(expected);
	});

	// Biome 2.6 formats Markdown and pads table cells to one width
	it("reads a table whose cells the formatter padded", () => {
		const doc = [
			"| Field          | Value         |",
			"| -------------- | ------------- |",
			"| Prebid version | `10.11.0-pre` |",
			"| Size           | 271520 bytes  |",
			"| SHA-256        | `abc123`      |",
			"",
			"Modules: a, b",
		].join("\n");
		expect(parseDoc(doc)).toEqual(expected);
	});

	it("reads a table saved with Windows line endings", () => {
		const doc = [
			"| Prebid version | `10.11.0-pre` |",
			"| Size | 271520 bytes |",
			"| SHA-256 | `abc123` |",
			"",
			"Modules: a, b",
		].join("\r\n");
		expect(parseDoc(doc)).toEqual(expected);
	});
});

describe("committed Prebid bundle (public/prebid/prebid.js)", () => {
	const bundle = readFileSync(BUNDLE_PATH);
	const header = parseBundleHeader(bundle.toString("utf8"));
	const doc = parseDoc(readFileSync(DOC_PATH, "utf8"));

	it("has a Prebid banner with the custom adapters", () => {
		expect(header, "no prebid.js banner at the top of the file").not.toBeNull();
		for (const adapter of CUSTOM_ADAPTERS) {
			expect(header?.modules, adapter).toContain(adapter);
		}
	});

	it("stays below the size budget", () => {
		expect(bundle.byteLength).toBeLessThan(MAX_BUNDLE_BYTES);
	});

	it("matches the version, size, hash and modules recorded in the doc", () => {
		const sha256 = createHash("sha256").update(bundle).digest("hex");
		expect(sha256, DOC_HINT).toBe(doc.sha256);
		expect(bundle.byteLength, DOC_HINT).toBe(doc.size);
		expect(header?.version, DOC_HINT).toBe(doc.version);
		expect(header?.modules, DOC_HINT).toEqual(doc.modules);
	});

	// Production does not need it: it swaps real bids for fake ones by rules from
	// `pbjs.setConfig({ debugging })`, kept in sessionStorage across pages. The banner lists only
	// the modules the build was asked for, and code pulled in another way would not show there,
	// so the code is checked too, by DEBUGGING_MODULE_MARKERS
	it("does not ship the debugging module", () => {
		expect(header?.modules, "banner lists debugging").not.toContain(
			"debugging",
		);
		// Booleans, so a failure does not print the whole bundle
		for (const marker of DEBUGGING_MODULE_MARKERS) {
			expect(bundle.includes(marker), `bundle has "${marker}"`).toBe(false);
		}
	});
});
