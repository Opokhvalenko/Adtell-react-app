import type { ReactNode } from "react";

type Props = {
	title: string;
	description?: string;
	/** Buttons or status on the right; they drop under the title on phones. */
	actions?: ReactNode;
};

/** One header pattern for every app page: title, one line of context, optional actions. */
export function PageHeader({ title, description, actions }: Props) {
	return (
		<header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
			<div className="min-w-0">
				<h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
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
