import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { safeStringify } from "@/lib/safeJson";
import { AUCTION_TEXT } from "./auctionText";
import { type AuctionEvent, describeEvent, eventTime } from "./describeEvent";

/** Events can share a millisecond (replayed log, several wins at once), so each gets its own id. */
export type LoggedEvent = AuctionEvent & { id: number };

const MAX_LOG_ROWS = 20;

/** One line; its JSON is on the page only while it is open: one auction is over 100,000 characters. */
function LogRow({ event }: { event: LoggedEvent }) {
	const [open, setOpen] = useState(false);
	return (
		<li className="rounded-control text-sm odd:bg-surface-2/50">
			<details onToggle={(e) => setOpen(e.currentTarget.open)}>
				<summary className="flex cursor-pointer list-none items-start gap-2 rounded-control px-2 py-1.5 text-fg hover:bg-surface-2 pointer-coarse:py-3 [&::-webkit-details-marker]:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent">
					<ChevronRight
						aria-hidden="true"
						className={cn(
							"mt-0.5 size-4 shrink-0 text-muted",
							open && "rotate-90",
						)}
					/>
					<span className="min-w-0 wrap-break-word">
						<span className="tabular-nums text-muted">
							{eventTime(event.ts)}
						</span>
						{" · "}
						{describeEvent(event)}
					</span>
				</summary>
				{open && (
					<pre className="whitespace-pre-wrap break-all pb-2 pl-8 pr-2 font-mono text-xs text-muted">
						{safeStringify(event.payload)}
					</pre>
				)}
			</details>
		</li>
	);
}

/** The newest events first. */
export default function AuctionLog({
	id,
	events,
	total,
}: {
	id: string;
	events: readonly LoggedEvent[];
	/** Every event since the page opened, also those it no longer keeps. */
	total: number;
}) {
	return (
		<div id={id} className="space-y-2">
			{total > MAX_LOG_ROWS && (
				<p className="text-xs text-muted">
					{AUCTION_TEXT.latestEvents(MAX_LOG_ROWS, total)}
				</p>
			)}
			<ol className="max-h-80 space-y-1 overflow-y-auto rounded-card border border-border bg-surface p-2">
				{events.slice(0, MAX_LOG_ROWS).map((event) => (
					<LogRow key={event.id} event={event} />
				))}
			</ol>
		</div>
	);
}
