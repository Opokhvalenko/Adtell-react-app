import { type ReactNode, useId } from "react";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import type { InfoItem } from "./infoText";

/** An inline text link in the info pages: underlined, so it is not told by colour alone. */
export const INFO_LINK =
	"rounded-control font-medium text-accent-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** A static reading page: its own tab title, one `h1`, the reading width of an article. */
export function InfoArticle({
	documentTitle,
	title,
	children,
}: {
	documentTitle: string;
	title: string;
	children: ReactNode;
}) {
	useDocumentTitle(documentTitle);
	return (
		<article className="max-w-2xl space-y-6 py-4 text-fg">
			<h1
				tabIndex={-1}
				className="text-3xl font-semibold tracking-tight focus:outline-none sm:text-4xl"
			>
				{title}
			</h1>
			{children}
		</article>
	);
}

export function InfoSection({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section aria-labelledby={id} className="space-y-2">
			<h2 id={id} className="text-xl font-semibold">
				{title}
			</h2>
			{children}
		</section>
	);
}

export function InfoList({ items }: { items: readonly InfoItem[] }) {
	return (
		<ul className="list-disc space-y-2 pl-5">
			{items.map((item) => (
				<li key={item.key ?? item.label}>
					{item.key ? (
						<code className="rounded bg-surface-2 px-1 py-0.5 text-sm">
							{item.key}
						</code>
					) : (
						<span className="font-medium">{item.label}</span>
					)}
					: {item.text}
					{item.link && (
						<>
							{" "}
							<a
								href={item.link.href}
								target="_blank"
								rel="noopener noreferrer"
								className={INFO_LINK}
							>
								{item.link.label}
							</a>
							.
						</>
					)}
				</li>
			))}
		</ul>
	);
}
