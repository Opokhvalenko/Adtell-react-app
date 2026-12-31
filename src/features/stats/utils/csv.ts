/** Tabs and line breaks too: a pasted table would start a new cell at each of them. */
const CONTROLS = /\p{Cc}+/gu;
/**
 * What makes Excel and Sheets run a cell as a formula, at the start of a value or after a
 * semicolon: with a decimal comma (Ukraine) Excel splits the file there, whatever the quotes say.
 */
const FORMULA_START = /(^|;)([\s"]*[=+\-@＝＋－＠])/gu;

/** Texts come from a public endpoint, so any of them may carry a formula: neutralise it. */
function cell(value: string | null): string {
	if (value === null) return "";
	const safe = value.replace(CONTROLS, " ").replace(FORMULA_START, "$1'$2");
	return /[",]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The lines of a table, its header first; `null` is an empty cell. */
export function tableToCsv(
	lines: ReadonlyArray<ReadonlyArray<string | null>>,
	lineEnd = "\n",
): string {
	return lines.map((line) => line.map(cell).join(",")).join(lineEnd);
}
