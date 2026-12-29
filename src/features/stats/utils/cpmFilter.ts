import { formatFullCount } from "@/lib/format";
import { PRICE_CURRENCY } from "../constants/metrics";
import type { StatsFilters } from "../types";

/** The largest CPM the backend takes, in an event and in a filter. */
const MAX_CPM = 1000;
/** Prices are compared in cents. A comma too: the number keyboard of many phones has no point. */
const CPM_TEXT = /^(?:\d+(?:[.,]\d{1,2})?|[.,]\d{1,2})$/;

export type CpmField = "from" | "to";
/** Short in the messages: the longest one has room for two lines on a phone. */
const CPM_FIELD_NAMES: Record<CpmField, string> = {
	from: "CPM from",
	to: "CPM to",
};
export const CPM_FIELD_LABELS: Record<CpmField, string> = {
	from: `${CPM_FIELD_NAMES.from}, ${PRICE_CURRENCY}`,
	to: `${CPM_FIELD_NAMES.to}, ${PRICE_CURRENCY}`,
};
const quoted = (field: CpmField) => `«${CPM_FIELD_NAMES[field]}»`;

export const CPM_FILTER_TEXT = {
	hint: "Events without a price count as 0.",
	notAPrice: (wrong: readonly CpmField[]) =>
		`Not applied: ${wrong.map(quoted).join(" and ")} must be 0 to ${formatFullCount(MAX_CPM)} with at most two decimals.`,
	fromAboveTo: `Not applied: ${quoted("from")} is above ${quoted("to")}.`,
} as const;

export type CpmRange =
	| { filter: Pick<StatsFilters, "cpmMin" | "cpmMax"> }
	| { error: string; wrong: CpmField[] };

/** A price, `undefined` for an empty field, `null` for text that is not a price. */
function readCpm(text: string): number | undefined | null {
	const trimmed = text.trim();
	if (trimmed === "") return undefined;
	if (!CPM_TEXT.test(trimmed)) return null;
	const value = Number(trimmed.replace(",", "."));
	return value <= MAX_CPM ? value : null;
}

/** The two CPM fields as a filter, or what is wrong and in which field. */
export function readCpmRange(from: string, to: string): CpmRange {
	const cpmMin = readCpm(from);
	const cpmMax = readCpm(to);
	if (cpmMin === null || cpmMax === null) {
		const wrong: CpmField[] = [];
		if (cpmMin === null) wrong.push("from");
		if (cpmMax === null) wrong.push("to");
		return { error: CPM_FILTER_TEXT.notAPrice(wrong), wrong };
	}
	if (cpmMin !== undefined && cpmMax !== undefined && cpmMin > cpmMax)
		return { error: CPM_FILTER_TEXT.fromAboveTo, wrong: ["from", "to"] };
	return { filter: { cpmMin, cpmMax } };
}
