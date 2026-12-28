import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

export const AD_SLOT_TEXT = {
	label: "Advertisement",
	empty: "No ad right now",
} as const;

type Props = {
	id: string;
	boxRef?: Ref<HTMLDivElement>;
	/** The reserved size: the box keeps it while it waits and when it stays empty. */
	width: number;
	height: number;
	banner: boolean;
	className?: string;
	disableBadge?: boolean;
	children?: ReactNode;
};

/** The «Advertisement» label and the framed box of a fixed size that an ad is drawn into. */
export default function AdSlotBox({
	id,
	boxRef,
	width,
	height,
	banner,
	className,
	disableBadge = false,
	children,
}: Props) {
	return (
		<div
			className={cn(
				"relative inline-flex max-w-full flex-col items-center gap-1.5",
				className,
			)}
		>
			{!disableBadge && (
				<span className="text-xs font-medium uppercase leading-none tracking-wider text-muted">
					{AD_SLOT_TEXT.label}
				</span>
			)}
			<div
				id={id}
				ref={boxRef}
				className={cn(
					// content-box: the 1px frame sits outside the reserved size, as the module sizes it
					"ad-slot box-content max-w-full rounded-control border border-border bg-surface",
					"flex items-center justify-center text-center relative overflow-hidden",
					// Below ad-fit the phone banner spans the screen (index.css): a side frame
					// would push it 1 px past each edge, round corners would clip the creative
					banner && "max-ad-fit:rounded-none max-ad-fit:border-x-0",
				)}
				style={{ width, height, minHeight: height }}
			>
				{children}
			</div>
		</div>
	);
}
