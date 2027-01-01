import type { ReactNode, RefObject } from "react";
import { cn } from "@/lib/cn";

type Props = {
	title: string;
	description?: string;
	/** Buttons or status on the right; without `note` they drop under the title on phones. */
	actions?: ReactNode;
	/**
	 * What the actions came to: a place of its own under them, or under the description on phones.
	 * The actions then stand level with the title at every width.
	 */
	note?: ReactNode;
	/** Lets the page move focus to the title (e.g. after the item that had focus is gone). */
	titleRef?: RefObject<HTMLHeadingElement | null>;
};

/** One header pattern for every app page: title, one line of context, optional actions. */
export function PageHeader({
	title,
	description,
	actions,
	note,
	titleRef,
}: Props) {
	const hasNote = note !== undefined;
	return (
		<header
			className={cn(
				"border-b border-border pb-5",
				hasNote
					? "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1"
					: "flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
			)}
		>
			<div className={hasNote ? "contents" : "min-w-0"}>
				<h1
					ref={titleRef}
					tabIndex={-1}
					className="text-2xl font-semibold tracking-tight text-fg outline-none sm:text-3xl"
				>
					{title}
				</h1>
				{description && (
					<p
						className={cn(
							"text-sm text-muted",
							hasNote ? "max-sm:col-span-2 sm:row-start-2" : "mt-1",
						)}
					>
						{description}
					</p>
				)}
			</div>
			{actions && (
				<div
					className={cn(
						"flex shrink-0 flex-wrap items-center gap-2",
						hasNote && "col-start-2 row-start-1 self-center justify-self-end",
					)}
				>
					{actions}
				</div>
			)}
			{hasNote && (
				// Room for two lines, the longest message, so the page never jumps
				<div className="min-h-8 text-xs text-muted max-sm:col-span-2 sm:col-start-2 sm:row-start-2 sm:w-72 sm:text-right">
					{note}
				</div>
			)}
		</header>
	);
}
