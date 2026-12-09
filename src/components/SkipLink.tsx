import type { MouseEvent } from "react";
import { NAV_TEXT } from "./nav/navText";

/** The `id` of each shell's `<main>`: the one target of the skip link. */
export const MAIN_CONTENT_ID = "main-content";

/** For each `<main>` target: clears the sticky header (`h-14`, like the asides' `top-20`), no focus box. */
export const MAIN_CONTENT_CLASS = "scroll-mt-20 focus:outline-none";

/**
 * Moves focus itself instead of following the hash: no extra history entry under the data
 * router, and focus lands on `<main>` in every browser (some only scroll on a hash jump).
 */
function focusMainContent(event: MouseEvent<HTMLAnchorElement>): void {
	event.preventDefault();
	document.getElementById(MAIN_CONTENT_ID)?.focus();
}

/** The first tab stop of every shell: jumps past the sticky header to the page content. */
export default function SkipLink() {
	return (
		<a
			href={`#${MAIN_CONTENT_ID}`}
			onClick={focusMainContent}
			className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-60 focus:rounded-control focus:border focus:border-border focus:bg-surface focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-fg focus:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
		>
			{NAV_TEXT.skipToContent}
		</a>
	);
}
