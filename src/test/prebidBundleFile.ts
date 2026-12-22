import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** The Prebid bundle the site ships (`/prebid/prebid.js`, loaded by `ensurePrebid` on pages with ad slots). */
export const BUNDLE_PATH = resolve(__dirname, "../../public/prebid/prebid.js");

let cachedSource: string | undefined;

/** The shipped bundle's source, read once per test file. */
export function readShippedPrebid(): string {
	cachedSource ??= readFileSync(BUNDLE_PATH, "utf8");
	return cachedSource;
}
