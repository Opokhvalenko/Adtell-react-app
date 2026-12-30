import type { FocusEvent, Ref } from "react";
import { TEXT_BUTTON_CLASSES } from "@/components/ui/textButton";
import { cn } from "@/lib/cn";
import { FILTER_TEXT } from "./filterText";

type Props = {
	onReset: () => void;
	className?: string;
	ref?: Ref<HTMLButtonElement>;
	onBlur?: (e: FocusEvent) => void;
};

/** «Reset filters»: under the fields, and in the table when nothing matches them. */
export function ResetFilters({ onReset, className, ref, onBlur }: Props) {
	return (
		<button
			ref={ref}
			type="button"
			className={cn(
				TEXT_BUTTON_CLASSES,
				"min-h-6 shrink-0 cursor-pointer",
				className,
			)}
			// The field being typed in keeps the focus, so its text is not applied before the reset
			onMouseDown={(e) => e.preventDefault()}
			onClick={onReset}
			onBlur={onBlur}
		>
			{FILTER_TEXT.reset}
		</button>
	);
}
