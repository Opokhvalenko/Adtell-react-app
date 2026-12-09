import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { BRAND_NAME } from "@/components/Logo";

export const NOT_FOUND_TEXT = {
	title: "Page not found",
	documentTitle: `Page not found · ${BRAND_NAME}`,
	lead: "There is no page at this address:",
	home: "Go to the news",
} as const;

/** A real 404 instead of a silent jump home, so a mistyped or stale link is noticed. */
export default function NotFound() {
	const { pathname } = useLocation();

	useEffect(() => {
		const previous = document.title;
		document.title = NOT_FOUND_TEXT.documentTitle;
		return () => {
			document.title = previous;
		};
	}, []);

	return (
		<div className="text-center py-12">
			<p
				aria-hidden="true"
				className="mb-4 text-6xl font-semibold tabular-nums text-muted"
			>
				404
			</p>
			<h1 className="text-2xl font-semibold text-fg mb-2">
				{NOT_FOUND_TEXT.title}
			</h1>
			<p className="text-muted mb-1">{NOT_FOUND_TEXT.lead}</p>
			<p className="mb-6">
				<code className="break-all rounded bg-surface-2 px-2 py-1 text-sm text-fg">
					{pathname}
				</code>
			</p>
			<Link to="/" className="btn-primary">
				{NOT_FOUND_TEXT.home}
			</Link>
		</div>
	);
}
