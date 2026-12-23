import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

/** Tailwind's `lg` and `xl`, in rem as Tailwind writes them: a larger default font moves both. */
const LG = "64rem";
const XL = "80rem";
/**
 * Where the inline nav replaces the menu, as in Header's classes: from `lg` with a mouse (or no
 * pointer), from `xl` on a touch screen, where 44 px targets do not fit one row below it.
 */
const INLINE_NAV_QUERY = [
	`(min-width: ${LG}) and (pointer: fine)`,
	`(min-width: ${LG}) and (pointer: none)`,
	`(min-width: ${XL})`,
].join(", ");

/**
 * Open state of the small-screen menu. Every navigation (a menu link, a link elsewhere, Back,
 * a query change) changes `location.key`, and the menu closes on it. The state is adjusted while
 * rendering (not in an effect), so it is never shown open for a frame, and Back to the page it
 * was opened on does not reopen it. Escape closes it and gives focus back to the button; a press
 * outside the button and the panel closes it too.
 */
export function useMobileMenu() {
	const { key } = useLocation();
	const [menu, setMenu] = useState({ isOpen: false, key });
	if (menu.key !== key) setMenu({ isOpen: false, key });
	const isOpen = menu.isOpen && menu.key === key;

	const buttonRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLElement>(null);

	const close = () => setMenu((m) => ({ ...m, isOpen: false }));
	const closeAndFocus = () => {
		close();
		buttonRef.current?.focus();
	};
	const toggle = () => setMenu((m) => ({ ...m, isOpen: !m.isOpen }));

	useEffect(() => {
		if (!isOpen) return;
		const shut = () => setMenu((m) => ({ ...m, isOpen: false }));
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target;
			if (!(target instanceof Node)) return;
			if (buttonRef.current?.contains(target)) return;
			if (panelRef.current?.contains(target)) return;
			shut();
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			shut();
			buttonRef.current?.focus();
		};
		// Widening the window to the inline nav hides the button and panel: close instead of
		// keeping aria-expanded on a hidden button
		const wide = window.matchMedia?.(INLINE_NAV_QUERY);
		const onWide = (event: MediaQueryListEvent) => {
			if (event.matches) shut();
		};
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		wide?.addEventListener("change", onWide);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
			wide?.removeEventListener("change", onWide);
		};
	}, [isOpen]);

	return { isOpen, toggle, closeAndFocus, buttonRef, panelRef };
}
