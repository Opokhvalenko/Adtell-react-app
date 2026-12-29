import type { ReactNode } from "react";
import { ARTICLE_TEXT } from "./articleText";
import { useScrollsSideways } from "./useScrollsSideways";

type ArticleTableProps = {
	/** The caption's text; without one the frame gets a general name. */
	caption: string;
	children?: ReactNode;
};

/**
 * A table of a story in a frame: a wide one scrolls inside it and the page stays put. As with a
 * code block, only a frame that scrolls is a Tab stop with a name. The story lies on the page, not
 * on a card, so the edge shadow takes the page's colour.
 */
export function ArticleTable({ caption, children }: ArticleTableProps) {
	const { ref, scrolls } = useScrollsSideways<HTMLDivElement>();

	const reachable = scrolls
		? {
				role: "group",
				"aria-label": caption || ARTICLE_TEXT.table,
				tabIndex: 0,
			}
		: {};
	return (
		<div
			ref={ref}
			{...reachable}
			className="scroll-fade-x [--fade-cover:var(--app-page)] my-7 overflow-x-auto focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent [&>table]:my-0"
		>
			<table>{children}</table>
		</div>
	);
}
