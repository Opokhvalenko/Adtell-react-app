import {
	type FocusEvent,
	type RefObject,
	useLayoutEffect,
	useRef,
} from "react";

type FeedFocusProps = {
	readonly ref: RefObject<HTMLElement | null>;
	readonly onFocus: (event: FocusEvent<HTMLElement>) => void;
	readonly onBlur: (event: FocusEvent<HTMLElement>) => void;
};

/**
 * A refresh of the feed can move the story with the focus to another list, or take it out: its
 * link goes, and focus falls to the body. Then focus goes to the same story's new link, or to the
 * page's h1 if the story is gone. Returns the props of the element around the stories.
 */
export function useStoryFocus(
	titleRef: RefObject<HTMLHeadingElement | null>,
): FeedFocusProps {
	const ref = useRef<HTMLElement>(null);
	/** The address of the link with the focus. React sends no blur for a link it removes. */
	const focusedHref = useRef<string | null>(null);

	// After every render: whatever took the link away
	useLayoutEffect(() => {
		if (focusedHref.current === null) return;
		const active = document.activeElement;
		if (active !== null && active !== document.body) return;
		const links = ref.current?.querySelectorAll("a") ?? [];
		const link = Array.from(links).find(
			(a) => a.getAttribute("href") === focusedHref.current,
		);
		// Not in the feed any more, or the feed is not on screen: nothing to bring the focus back to
		if (!link) focusedHref.current = null;
		// No scroll: the refresh alone does not move the reader
		(link ?? titleRef.current)?.focus({ preventScroll: true });
	});

	return {
		ref,
		onFocus: ({ target }) => {
			focusedHref.current = target.getAttribute("href");
		},
		onBlur: ({ target }) => {
			// Still the active element: the whole window lost the focus, not the link
			if (document.activeElement !== target) focusedHref.current = null;
		},
	};
}
