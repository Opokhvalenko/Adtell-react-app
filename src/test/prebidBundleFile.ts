import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** The Prebid bundle the site ships (`<script src="/prebid/prebid.js">` in index.html). */
export const BUNDLE_PATH = resolve(__dirname, "../../public/prebid/prebid.js");

let cachedSource: string | undefined;

/** The shipped bundle's source, read once per test file. */
export function readShippedPrebid(): string {
	cachedSource ??= readFileSync(BUNDLE_PATH, "utf8");
	return cachedSource;
}
