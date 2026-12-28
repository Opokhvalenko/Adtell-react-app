import { type RefObject, useEffect, useRef, useState } from "react";

/** The part of a TanStack Query result that a retry needs. */
type RetriedQuery = {
	readonly data: unknown;
	readonly error: Error | null;
	readonly isPending: boolean;
	readonly refetch: () => Promise<unknown>;
};

type RetryFocus = {
	/** For the page's h1 (with `tabIndex={-1}`), on the error screen and on the loaded page. */
	readonly titleRef: RefObject<HTMLHeadingElement | null>;
	readonly showError: boolean;
	readonly retrying: boolean;
	/** The last error; during a retry, the one it answers. */
	readonly error: Error | null;
	readonly retry: () => void;
};

/**
 * «Try again» of a page. With no data yet, a refetch puts the query back to
 * pending, so without this the error box and its focused button would turn into the skeleton.
 * When the retry ends, focus lost with the button moves to the page's h1.
 */
export function useRetryFocus(query: RetriedQuery): RetryFocus {
	/** The error the running retry answers; null when none runs. */
	const [retryingAfter, setRetryingAfter] = useState<Error | null>(null);
	/** Set when a retry ends; the effect below moves focus once its result is rendered. */
	const [focusTitle, setFocusTitle] = useState(false);
	const titleRef = useRef<HTMLHeadingElement>(null);

	useEffect(() => {
		// Set in the retry's `finally`, after the answer: this render already shows its result
		if (!focusTitle) return;
		// A loaded page, or an error with no «Try again» (404), removes the focused button, which
		// leaves focus on the body: it moves to the h1. A retryable error keeps the button and its
		// focus, and focus the reader has moved somewhere else stays there
		const active = document.activeElement;
		if (active === null || active === document.body) titleRef.current?.focus();
		setFocusTitle(false);
	}, [focusTitle]);

	async function retry(): Promise<void> {
		// A second press sends nothing: the button is busy once this renders, and before that
		// TanStack Query joins a refetch of a query with no data to the one already running
		setRetryingAfter(query.error);
		try {
			await query.refetch();
		} finally {
			setRetryingAfter(null);
			setFocusTitle(true);
		}
	}

	const noData = query.data === undefined;
	// With data on hand (a refresh that failed) the error stays on the query until the answer
	const retrying = retryingAfter !== null && (noData || query.error !== null);
	return {
		titleRef,
		showError: retrying || (!query.isPending && noData),
		retrying,
		error: query.error ?? retryingAfter,
		retry: () => void retry(),
	};
}
