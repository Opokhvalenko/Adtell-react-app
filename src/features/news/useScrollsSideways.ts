import { type RefObject, useEffect, useRef, useState } from "react";

type ScrollsSideways<T extends HTMLElement> = {
	/** For the box that scrolls. */
	ref: RefObject<T | null>;
	scrolls: boolean;
};

/**
 * Whether the content of a box is wider than the box. The keyboard must reach a box that scrolls
 * (WCAG 2.1.1); one that fits needs no extra Tab stop.
 */
export function useScrollsSideways<
	T extends HTMLElement,
>(): ScrollsSideways<T> {
	const ref = useRef<T>(null);
	const [scrolls, setScrolls] = useState(false);

	// Block content such as a table is watched too: it can grow (a font or an image loads) while
	// the box keeps its size. Again after every render, as new text can be wider and has no
	// element of its own. The observer also reports once at the start
	useEffect(() => {
		const box = ref.current;
		if (!box) return;
		const observer = new ResizeObserver(() =>
			setScrolls(box.scrollWidth > box.clientWidth),
		);
		observer.observe(box);
		for (const child of box.children) observer.observe(child);
		return () => observer.disconnect();
	});

	return { ref, scrolls };
}
