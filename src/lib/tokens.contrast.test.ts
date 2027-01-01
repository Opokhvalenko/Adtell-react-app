import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SOURCE_HUES } from "./sourceHue";

/** WCAG AA: body text 4.5:1, chart lines and other graphics 3:1. */
const TEXT_MIN = 4.5;
const GRAPHIC_MIN = 3;

const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");

/** The `--app-*` hex values inside one block (`:root {` or `html.dark {`). */
function tokens(selector: string): Record<string, string> {
	// The token blocks start at the beginning of a line (`:root` also appears indented in @layer base)
	const start = css.indexOf(`\n${selector} {`);
	// A renamed block must fail loudly, not re-test the light values as dark
	if (start < 0) throw new Error(`No ${selector} block in index.css`);
	const body = css.slice(start, css.indexOf("}", start));
	const out: Record<string, string> = {};
	for (const [, name, value] of body.matchAll(
		/--app-([\w-]+):\s*(#[0-9a-f]{6})/gi,
	)) {
		out[name] = value;
	}
	if (Object.keys(out).length === 0)
		throw new Error(`No hex --app-* tokens in ${selector}`);
	return out;
}

function luminance(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

const TEXT_PAIRS: [string, string][] = [
	["fg", "page"],
	["fg", "surface"],
	["muted", "page"],
	["muted", "surface"],
	["accent", "page"],
	["accent", "surface"],
	["on-accent", "accent-solid"],
	["accent-ink", "accent-soft"],
	// Links in a story, on About and Privacy
	["accent-ink", "page"],
	["danger", "page"],
	["danger", "surface"],
	// The quiet Delete on hover
	["danger", "surface-2"],
	// «HTML» / «No preview» in the thumbnail box, and the Paused badge
	["muted", "surface-2"],
];
const GRAPHIC_PAIRS: [string, string][] = [
	["accent", "surface"],
	["chart-2", "surface"],
	["chart-3", "surface"],
	// The frame of a field, against the field itself and the page around it (WCAG 1.4.11)
	["control-border", "surface"],
	["control-border", "page"],
	// The table filters stand on the tinted header row
	["control-border", "surface-2"],
];

describe.each([
	["light", ":root"],
	["dark", "html.dark"],
])("%s theme tokens", (_, selector) => {
	const light = tokens(":root");
	// The dark block only lists what changes
	const t = selector === ":root" ? light : { ...light, ...tokens(selector) };

	it.each(TEXT_PAIRS)("%s on %s is readable text", (fg, bg) => {
		expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(TEXT_MIN);
	});

	it.each(GRAPHIC_PAIRS)("%s on %s is a visible line", (fg, bg) => {
		expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(GRAPHIC_MIN);
	});
});

describe("dark theme block", () => {
	it("redefines the base colours, so the dark run tests dark values", () => {
		const dark = tokens("html.dark");
		for (const name of ["page", "surface", "fg", "muted", "accent"]) {
			expect(dark[name]).toBeDefined();
		}
	});
});

describe("source avatar colours", () => {
	it.each([...SOURCE_HUES])("white text on %s is readable", (hue) => {
		expect(contrast("#ffffff", hue)).toBeGreaterThanOrEqual(TEXT_MIN);
	});
});
