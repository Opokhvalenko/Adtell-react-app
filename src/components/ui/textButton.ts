/**
 * A button that reads as a link: «Try again» or «Sign in» beside a message. Without a touch
 * height, for a link inside a sentence, which WCAG 2.5.8 exempts from the 44 px target.
 */
export const TEXT_BUTTON_BASE =
	"rounded-control font-medium text-accent-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/** The same on its own line, with the 44 px a finger needs. */
export const TEXT_BUTTON_CLASSES = `${TEXT_BUTTON_BASE} pointer-coarse:min-h-11`;
