/**
 * Saved-view names by the backend's rules (`saved-views/name.ts`), so a name the page accepts is
 * one the server accepts, and «same name» means the same thing on both sides.
 */

/** Longest name in code points, counted after trim and NFC (as the backend). */
export const VIEW_NAME_MAX = 60;

export const VIEW_NAME_TEXT = {
	defaultName: "Default",
	invisible: "Use letters, digits or symbols, without invisible characters.",
	tooLong: `Use at most ${VIEW_NAME_MAX} characters.`,
} as const;

/**
 * Control, format (zero-width, bidi overrides), lone surrogate halves, private-use,
 * line/paragraph separators, and the blank "letters" and "symbols" that draw nothing.
 */
const FORBIDDEN =
	/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}\u115F\u1160\u3164\uFFA0\u2800]/u;
/** A letter, digit, punctuation mark or symbol (emoji included). */
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;
/** Every kind of space: one plain space in the key. */
const SPACES = /\p{Zs}/gu;

/** The name Save sends: trimmed, NFC; an empty field saves «Default». */
export function effectiveViewName(raw: string): string {
	return raw.trim().normalize("NFC") || VIEW_NAME_TEXT.defaultName;
}

/** Why the server would refuse this name, or `null` when it is fine. Expects `effectiveViewName`. */
export function checkViewName(name: string): string | null {
	if (FORBIDDEN.test(name) || !VISIBLE.test(name)) {
		return VIEW_NAME_TEXT.invisible;
	}
	// Code points, not UTF-16 units: an emoji is one character
	if ([...name].length > VIEW_NAME_MAX) return VIEW_NAME_TEXT.tooLong;
	return null;
}

/** Two names with the same key are one name: case and the kind of space are ignored. */
export function viewNameKey(name: string): string {
	return name.replace(SPACES, " ").toLowerCase().normalize("NFC");
}
