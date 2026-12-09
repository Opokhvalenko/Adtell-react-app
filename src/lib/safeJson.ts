/** Indent of JSON shown to people or saved to a file. */
export const JSON_INDENT = 2;

/** Put in place of an object that contains itself. */
export const CIRCULAR = "[Circular]";

/** Shown for a value that has neither a JSON nor a text form. */
export const UNSERIALIZABLE = "[Unserializable]";

/**
 * A replacer that never throws on Prebid-style payloads: a BigInt becomes its digits, and an
 * object met again inside itself becomes `CIRCULAR`. Only ancestors count, so one object
 * referenced twice side by side is written twice, not marked circular.
 */
function tolerantReplacer(): (
	this: unknown,
	key: string,
	value: unknown,
) => unknown {
	const ancestors: unknown[] = [];
	return function (this: unknown, _key: string, value: unknown): unknown {
		if (typeof value === "bigint") return value.toString();
		if (typeof value !== "object" || value === null) return value;
		// `this` is the object holding `value`: drop the ancestors we have left
		while (ancestors.length > 0 && ancestors.at(-1) !== this) ancestors.pop();
		if (ancestors.includes(value)) return CIRCULAR;
		ancestors.push(value);
		return value;
	};
}

/**
 * Valid, readable JSON for any value, so one bad payload never spoils a whole export.
 * Falls back to text only when JSON has no form for it (e.g. `undefined`) or a `toJSON`
 * throws; never throws itself, because it runs while rendering.
 */
export function safeStringify(value: unknown): string {
	try {
		return (
			JSON.stringify(value, tolerantReplacer(), JSON_INDENT) ?? asText(value)
		);
	} catch {
		return asText(value);
	}
}

/** `String(value)`, or `UNSERIALIZABLE` when even that throws (no prototype, a throwing `toString`). */
function asText(value: unknown): string {
	try {
		return String(value);
	} catch {
		return UNSERIALIZABLE;
	}
}
