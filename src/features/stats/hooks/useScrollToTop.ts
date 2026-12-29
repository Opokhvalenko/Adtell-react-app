import { type RefObject, useLayoutEffect, useRef } from "react";

/**
 * For the scrolled frame of the table: other rows (a new `rowsKey`) start from the first one,
 * not in the middle, where the reader left the rows before them.
 */
export function useScrollToTop(rowsKey: string): RefObject<HTMLElement | null> {
	const frameRef = useRef<HTMLElement>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: scroll back only when the rows change
	useLayoutEffect(() => {
		if (frameRef.current) frameRef.current.scrollTop = 0;
	}, [rowsKey]);
	return frameRef;
}
