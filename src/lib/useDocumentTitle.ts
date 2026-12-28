import { useEffect } from "react";
import { BRAND_NAME } from "@/components/Logo";

/** The tab title of a page: its own name first, so it is readable in a narrow tab. */
export const pageTitle = (name: string): string => `${name} · ${BRAND_NAME}`;

/**
 * The tab title while the page is open; the previous title comes back when it closes.
 * `undefined` (the page does not know its name yet) leaves the title as it is.
 */
export function useDocumentTitle(title: string | undefined): void {
	useEffect(() => {
		if (title === undefined) return;
		const previous = document.title;
		document.title = title;
		return () => {
			document.title = previous;
		};
	}, [title]);
}
