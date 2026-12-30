import { GROUP_KEYS, type GroupKey } from "../types";

const DEFAULT_GROUP: readonly GroupKey[] = ["day"];

function isGroupKey(value: string): value is GroupKey {
	return (GROUP_KEYS as readonly string[]).includes(value);
}

/** The known keys of comma text, each once, in `GROUP_KEYS` order; may be none. */
export function knownGroupKeys(text: string): GroupKey[] {
	const picked = new Set(
		text
			.split(",")
			.map((part) => part.trim())
			.filter(isGroupKey),
	);
	return GROUP_KEYS.filter((key) => picked.has(key));
}

/**
 * Group keys from comma text (a link, a saved view): trimmed, case-sensitive, unknown and
 * repeated keys dropped, nothing left → `day`. Dropping is this app's own rule: the backend
 * rejects an unknown key, so the app never sends one. Always in `GROUP_KEYS` order, so the same
 * choice gives the same request whatever order it was clicked or saved in.
 */
export function parseGroupBy(text: string): GroupKey[] {
	const keys = knownGroupKeys(text);
	return keys.length > 0 ? keys : [...DEFAULT_GROUP];
}

/** Adds or removes one key; the last key stays, because the backend always groups by something. */
export function toggleGroupKey(
	keys: readonly GroupKey[],
	key: GroupKey,
): GroupKey[] {
	if (!keys.includes(key))
		return GROUP_KEYS.filter((k) => k === key || keys.includes(k));
	if (keys.length === 1) return [...keys];
	return keys.filter((k) => k !== key);
}

/** The `groupBy` query value (and the saved-view text) for a list of keys. */
export function groupByParam(keys: readonly GroupKey[]): string {
	return keys.join(",");
}
