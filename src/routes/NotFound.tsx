import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { NAV_TEXT } from "@/components/nav/navText";

export const NOT_FOUND_TEXT = {
	title: "Page not found",
	documentTitle: `Page not found · ${NAV_TEXT.brand}`,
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
				className="text-6xl font-bold text-gray-300 dark:text-gray-600 mb-4"
			>
				404
			</p>
			<h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100 mb-2">
				{NOT_FOUND_TEXT.title}
			</h1>
			<p className="text-gray-700 dark:text-gray-300 mb-1">
				{NOT_FOUND_TEXT.lead}
			</p>
			<p className="mb-6">
				<code className="break-all rounded bg-gray-100 px-2 py-1 text-sm text-gray-800 dark:bg-gray-700 dark:text-gray-100">
					{pathname}
				</code>
			</p>
			<Link
				to="/"
				className="inline-flex items-center justify-center px-6 py-3 rounded-xl text-base font-semibold bg-blue-600 text-white hover:bg-blue-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
			>
				{NOT_FOUND_TEXT.home}
			</Link>
		</div>
	);
}
