const WEB_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);

/**
 * The absolute href of `value` when it is an http(s) URL, otherwise null.
 * Use it for every link or image address that comes from data (feed items, article HTML, router
 * state): `javascript:`, `data:` and other schemes never reach an `href`/`src`.
 * A relative value resolves against `base`; without a base it is rejected, so it can never point
 * at this app by accident.
 */
export function toHttpUrl(value: unknown, base?: string): string | null {
	if (typeof value !== "string" || value.trim() === "") return null;
	try {
		const url = new URL(value, base);
		return WEB_PROTOCOLS.has(url.protocol) ? url.href : null;
	} catch {
		// Not a URL at all (or a relative one without a base)
		return null;
	}
}

/** Longer image addresses are refused: the BE stores at most this many characters. */
export const IMAGE_URL_MAX = 2048;

/**
 * The address of a picture from data (a feed story's `image`), or null.
 * Only an absolute `https:` URL without a user or password, at most `IMAGE_URL_MAX` long: the
 * value is written by any source site, so `http:`, relative and other schemes never reach a `src`.
 */
export function toHttpsImageUrl(value: unknown): string | null {
	// The BE caps what it sends; the parsed form may grow (percent-encoding), and that is fine
	if (typeof value === "string" && value.length > IMAGE_URL_MAX) return null;
	const href = toHttpUrl(value);
	if (!href) return null;
	const url = new URL(href);
	if (url.protocol !== "https:" || url.username || url.password) return null;
	return href;
}
