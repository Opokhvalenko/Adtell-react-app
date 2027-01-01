import { type RefObject, useLayoutEffect, useRef } from "react";

type ShownPage = {
	pageIndex: number;
	/** The rows belong to an earlier request. */
	waiting: boolean;
};

/**
 * For the list of a phone, which ends with Next and Previous: after a turn the reader would stay at
 * the end of the new rows. So once they come, the list gets the focus and its first row the screen.
 */
export function useFirstRowAfterTurn({ pageIndex, waiting }: ShownPage): {
	/** On the list; empty (a table, a message) means that nothing moves. */
	listRef: RefObject<HTMLUListElement | null>;
	onTurn: (index: number) => void;
} {
	const listRef = useRef<HTMLUListElement>(null);
	const turn = useRef<{ index: number; pressed: Element | null }>(null);

	// After every render: the rows may come at once or later, and a turn counts once
	useLayoutEffect(() => {
		if (!turn.current || waiting) return;
		const { index, pressed } = turn.current;
		turn.current = null;
		// Other filters meanwhile start at another page; a reader gone elsewhere is left there
		const focused = document.activeElement;
		const focusLeft = focused === pressed || focused === document.body;
		if (index !== pageIndex || !focusLeft) return;
		listRef.current?.focus({ preventScroll: true });
		listRef.current?.scrollIntoView({ block: "start" });
	});

	return {
		listRef,
		onTurn: (index) => {
			turn.current = { index, pressed: document.activeElement };
		},
	};
}
