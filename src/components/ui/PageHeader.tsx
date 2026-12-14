import type { ReactNode, RefObject } from "react";

type Props = {
	title: string;
	description?: string;
	/** Buttons or status on the right; they drop under the title on phones. */
	actions?: ReactNode;
	/** Lets the page move focus to the title (e.g. after the item that had focus is gone). */
	titleRef?: RefObject<HTMLHeadingElement | null>;
};

/** One header pattern for every app page: title, one line of context, optional actions. */
export function PageHeader({ title, description, actions, titleRef }: Props) {
	return (
		<header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
			<div className="min-w-0">
				<h1
					ref={titleRef}
					tabIndex={titleRef ? -1 : undefined}
					className="text-2xl font-semibold tracking-tight text-fg outline-none sm:text-3xl"
				>
					{title}
				</h1>
				{description && (
					<p className="mt-1 text-sm text-muted">{description}</p>
				)}
			</div>
			{actions && (
				<div className="flex shrink-0 flex-wrap items-center gap-2">
					{actions}
				</div>
			)}
		</header>
	);
}
