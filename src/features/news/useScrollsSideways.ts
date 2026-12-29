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

	// After every render: new content can be wider in a box of the same size, and the observer
	// reports only the box. It also reports once at the start
	useEffect(() => {
		const box = ref.current;
		if (!box) return;
		const observer = new ResizeObserver(() =>
			setScrolls(box.scrollWidth > box.clientWidth),
		);
		observer.observe(box);
		return () => observer.disconnect();
	});

	return { ref, scrolls };
}
