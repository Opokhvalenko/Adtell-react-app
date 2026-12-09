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
