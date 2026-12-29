/** The table tags a story may use; every other attribute than the spans below is dropped. */
export const TABLE_TAGS = [
	"table",
	"caption",
	"thead",
	"tbody",
	"tfoot",
	"tr",
	"th",
	"td",
] as const;

/** These hold only other table parts, so text right inside them is the whitespace of the markup. */
const PARTS_ONLY = new Set([
	"table",
	"colgroup",
	"thead",
	"tbody",
	"tfoot",
	"tr",
]);

const MIN_SPAN = 2;
/** The backend sends no wider span; a huge one would make the browser lay out a huge table. */
const MAX_SPAN = 100;
const WHOLE_NUMBER = /^\d+$/;

type CellSpans = { colSpan?: number; rowSpan?: number };

/** React warns about whitespace between table parts, and it is never shown. */
export function isBetweenTableParts(text: Node): boolean {
	const parent = text.parentElement;
	return parent !== null && PARTS_ONLY.has(parent.tagName.toLowerCase());
}

function toSpan(value: string | null): number | undefined {
	if (value === null || !WHOLE_NUMBER.test(value)) return undefined;
	const span = Number(value);
	return span >= MIN_SPAN && span <= MAX_SPAN ? span : undefined;
}

export function cellSpans(cell: Element): CellSpans {
	return {
		colSpan: toSpan(cell.getAttribute("colspan")),
		rowSpan: toSpan(cell.getAttribute("rowspan")),
	};
}
