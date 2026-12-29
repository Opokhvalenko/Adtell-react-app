import { type ReactNode, useEffect, useRef, useState } from "react";
import { ARTICLE_TEXT } from "./articleText";

/**
 * A code block of a story. When its lines are wider than the box, it scrolls sideways, so the
 * keyboard must reach it (WCAG 2.1.1); one that fits gets no extra Tab stop. A named group, not a
 * region: a story with many blocks would get many landmarks with the same name.
 */
export function CodeBlock({ children }: { children?: ReactNode }) {
	const ref = useRef<HTMLPreElement>(null);
	const [scrolls, setScrolls] = useState(false);

	// After every render: new code can be wider in a box of the same size, and the observer
	// reports only the box. It also reports once at the start
	useEffect(() => {
		const pre = ref.current;
		if (!pre) return;
		const observer = new ResizeObserver(() =>
			setScrolls(pre.scrollWidth > pre.clientWidth),
		);
		observer.observe(pre);
		return () => observer.disconnect();
	});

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
