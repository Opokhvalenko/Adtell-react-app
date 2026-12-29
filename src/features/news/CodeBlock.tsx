import type { ReactNode } from "react";
import { ARTICLE_TEXT } from "./articleText";
import { useScrollsSideways } from "./useScrollsSideways";

/**
 * A code block of a story. When its lines are wider than the box, it scrolls sideways, so the
 * keyboard must reach it; one that fits gets no extra Tab stop. A named group, not a region: a
 * story with many blocks would get many landmarks with the same name.
 */
export function CodeBlock({ children }: { children?: ReactNode }) {
	const { ref, scrolls } = useScrollsSideways<HTMLPreElement>();

	const reachable = scrolls
		? {
				role: "group",
				"aria-label": ARTICLE_TEXT.codeBlock,
				tabIndex: 0,
				className:
					"focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent",
			}
		: {};
	return (
		<pre ref={ref} {...reachable}>
			{children}
		</pre>
	);
}
