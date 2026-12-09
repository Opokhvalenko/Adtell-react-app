/**
 * Avatar colours for news sources. Each one carries white text at ≥ 4.9:1,
 * so the same list works in the light and the dark theme.
 */
export const SOURCE_HUES = [
	"#6d4aff",
	"#0b7a6e",
	"#c2410c",
	"#1d4ed8",
	"#be185d",
	"#4d7c0f",
	"#9333ea",
	"#0e7490",
] as const;

export type SourceHue = (typeof SOURCE_HUES)[number];

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const MIX_SHIFT = 16;

/** One domain always gets the same colour (FNV-1a string hash, not random). */
export function sourceHue(domain: string): SourceHue {
	let hash = FNV_OFFSET;
	for (const char of domain.toLowerCase()) {
		hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), FNV_PRIME) >>> 0;
	}
	// Fold the high bits in: `% 8` alone would only see the lowest three bits
	hash = (hash ^ (hash >>> MIX_SHIFT)) >>> 0;
	return SOURCE_HUES[hash % SOURCE_HUES.length];
}
