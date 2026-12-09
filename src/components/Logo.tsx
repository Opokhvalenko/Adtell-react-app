import { cn } from "@/lib/cn";

export const BRAND_NAME = "AdTell";
const MARK_LETTER = "A";

/** The brand mark and name: one accent square with «A», then «AdTell». */
export function Logo({ className }: { className?: string }) {
	return (
		<span className={cn("flex items-center gap-2", className)}>
			<span
				aria-hidden="true"
				className="flex size-6 shrink-0 items-center justify-center rounded-control bg-accent-solid text-xs font-semibold text-on-accent"
			>
				{MARK_LETTER}
			</span>
			<span className="whitespace-nowrap font-semibold tracking-tight text-fg">
				{BRAND_NAME}
			</span>
		</span>
	);
}
