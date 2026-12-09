export const ADS_WRAP_CSS =
	".ads-wrap{position:relative;display:block;margin:0 auto}";

export const ADS_SLOT_CSS =
	".ads-slot{position:relative;display:block;width:100%;height:100%;min-height:50px;overflow:hidden}";

export const ADS_SLOT_IFRAME_CSS =
	".ads-slot iframe{display:block;border:0;width:100%;height:100%;overflow:hidden}";

export const ADS_PLACEHOLDER_CSS =
	".ads-placeholder{position:absolute;inset:0}";

export const ADS_DOT_CSS =
	".ads-dot{width:8px;height:8px;border-radius:9999px;background:#9ca3af;animation:ads-pulse 1.4s ease-in-out infinite}";

export const ADS_KEYFRAMES_CSS =
	"@keyframes ads-pulse{0%,100%{transform:scale(1);opacity:.6}50%{transform:scale(1.3);opacity:1}}";

export const ADS_SIDE_FIXED_CSS = ".ads-side-fixed{position:fixed;z-index:30}";

/**
 * CSS під конкретний модуль.
 * @param {{includeIframe?: boolean, includeSideFixed?: boolean}} opts
 */
export function composeAdsCss(opts = {}) {
	const { includeIframe = false, includeSideFixed = false } = opts;
	return [
		ADS_WRAP_CSS,
		ADS_SLOT_CSS,
		includeIframe ? ADS_SLOT_IFRAME_CSS : "",
		ADS_PLACEHOLDER_CSS,
		ADS_DOT_CSS,
		ADS_KEYFRAMES_CSS,
		includeSideFixed ? ADS_SIDE_FIXED_CSS : "",
	]
		.filter(Boolean)
		.join("\n");
}
