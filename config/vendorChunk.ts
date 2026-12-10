/**
 * Which modules go into the `vendor` chunk: React, React DOM, React Router and the
 * packages they import. They change far less often than the app code, so the browser
 * keeps them cached across deploys.
 *
 * A pure module (no imports): `vite.config.ts` uses it for Rolldown's `codeSplitting`,
 * and the unit test checks it without loading Vite or its plugins.
 */
export const VENDOR_PACKAGES = [
	"react",
	"react-dom",
	"react-router",
	"react-router-dom",
	"scheduler",
	"cookie",
	"set-cookie-parser",
] as const;

const escapeRegExp = (text: string): string =>
	text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * `node_modules/<exact package name>/` with either path separator. The trailing separator
 * keeps look-alikes out (`react-dom-extra`, `react-is`, `@types/react`), and the last
 * `node_modules` segment also matches pnpm's nested layout.
 */
const VENDOR_MODULE_ID = new RegExp(
	`(?:^|[\\\\/])node_modules[\\\\/](?:${VENDOR_PACKAGES.map(escapeRegExp).join("|")})[\\\\/]`,
);

export function isVendorModule(id: string): boolean {
	return VENDOR_MODULE_ID.test(id);
}
