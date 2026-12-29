import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/** The page is already where it should be: a new one at its top, Back at the place it was left. */
const KEEP_PLACE = { preventScroll: true } as const;

/** A link in the page: where it leads, and which one it is of those that lead there. */
type UsedLink = { readonly path: string; readonly position: number };

/** This entry's place in the tab's history, as the router numbers it; `null` when it is missing. */
function historyIndex(): number | null {
	const idx: unknown = window.history.state?.idx;
	return typeof idx === "number" ? idx : null;
}

/** False for a missing element and for one that cannot take focus (hidden while a page loads). */
function tryFocus(element: HTMLElement | null | undefined): boolean {
	element?.focus(KEEP_PLACE);
	return element != null && document.activeElement === element;
}

function linksTo(path: string): HTMLAnchorElement[] {
	const links = document.querySelectorAll<HTMLAnchorElement>("main a[href]");
	return Array.from(links).filter(
		(link) => link.origin === window.location.origin && link.pathname === path,
	);
}

/** The page's own link a click (or Enter) landed on; `null` for the header, footer or a button. */
function usedLink(target: EventTarget | null): UsedLink | null {
	const link =
		target instanceof Element
			? target.closest<HTMLAnchorElement>("main a[href]")
			: null;
	if (!link) return null;
	const position = linksTo(link.pathname).indexOf(link);
	return position < 0 ? null : { path: link.pathname, position };
}

/** Notes the link the page at `from` was left by. New entries took the place of those after it. */
function noteLeftBy(
	leftBy: Map<number, UsedLink | null>,
	from: number,
	link: UsedLink | null,
): void {
	for (const entry of leftBy.keys()) {
		if (entry > from) leftBy.delete(entry);
	}
	leftBy.set(from, link);
}

/**
 * Focuses the page's `h1`, now or when it arrives (its code or answer can still be loading), and
 * again if another takes its place (a page that failed to load shows its error title).
 * Focus that moves elsewhere was moved by the reader or by the page, and is left there.
 * Returns what stops this.
 */
export function focusPageTitle(): () => void {
	let title: HTMLElement | null = null;
	const focusTitle = () => {
		if (title?.isConnected) return;
		const found = document.querySelector<HTMLElement>("main h1");
		// Set first: focusing it fires `focusin`, which must not count as the reader's move
		title = found;
		if (!tryFocus(found)) title = null;
	};
	const onFocusIn = (event: FocusEvent) => {
		if (event.target !== title) stop();
	};
	const observer = new MutationObserver(focusTitle);
	const stop = () => {
		observer.disconnect();
		document.removeEventListener("focusin", onFocusIn);
	};
	observer.observe(document.body, { childList: true, subtree: true });
	document.addEventListener("focusin", onFocusIn);
	focusTitle();
	return stop;
}

/**
 * A page change in the browser puts focus on the new page and a screen reader reads its title;
 * the router only swaps elements, so this does both. Back (and Forward) goes to the link the
 * reader left that page by, so the keyboard goes on from there; left by the header or footer,
 * to the title. A form that focuses its field does so after this (React Hook Form waits a tick),
 * so the field wins. Call once, above every page.
 */
export function usePageFocus(): void {
	const { pathname, key } = useLocation();
	const navigationType = useNavigationType();
	const latestType = useRef(navigationType);
	latestType.current = navigationType;
	const shownPath = useRef(pathname);
	/**
	 * The entry of the page now open. While the next page's code loads, the address and the
	 * router's number are already the next one's, and a second press adds one more entry.
	 */
	const shownIndex = useRef(historyIndex());
	/** The last click on the page now open. */
	const clicked = useRef<UsedLink | null>(null);
	/** By place in the history: the link each page was left by. */
	const leftBy = useRef(new Map<number, UsedLink | null>());

	useEffect(() => {
		// Capture: before the router acts on the click
		const onClick = (event: MouseEvent) => {
			clicked.current = usedLink(event.target);
		};
		document.addEventListener("click", onClick, true);
		return () => document.removeEventListener("click", onClick, true);
	}, []);

	useEffect(() => {
		// The first page (and its second run in StrictMode): the browser has placed focus itself
		if (shownPath.current === pathname) return;
		shownPath.current = pathname;
		const lastClick = clicked.current;
		clicked.current = null;
		const index = historyIndex();
		const from = shownIndex.current;
		if (from !== null && latestType.current === "PUSH") {
			noteLeftBy(leftBy.current, from, lastClick);
		}
		if (index !== null && latestType.current === "POP") {
			const used = leftBy.current.get(index);
			if (used && tryFocus(linksTo(used.path)[used.position])) return;
		}
		return focusPageTitle();
	}, [pathname]);

	// After the effect above, which needs the entry before this one. By key: a change of the
	// query alone is a new entry too
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on every new entry by design
	useEffect(() => {
		shownIndex.current = historyIndex();
	}, [key]);
}
