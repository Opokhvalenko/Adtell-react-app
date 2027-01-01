import type { FocusEvent, Ref } from "react";
import { TEXT_BUTTON_CLASSES } from "@/components/ui/textButton";
import { cn } from "@/lib/cn";
import { FILTER_TEXT } from "./filterText";

type Props = {
	onReset: () => void;
	className?: string;
	ref?: Ref<HTMLButtonElement>;
	onFocus?: () => void;
	onBlur?: (e: FocusEvent) => void;
};

/** «Reset filters»: under the fields, above the cards, and in the table when nothing matches them. */
export function ResetFilters(props: Props) {
	const { onReset, className, ref, onFocus, onBlur } = props;
	return (
		<button
			ref={ref}
			type="button"
			className={cn(
				TEXT_BUTTON_CLASSES,
				// Room between the words and the focus ring; the words stay level with the fields
				"-mx-1 min-h-6 shrink-0 cursor-pointer px-1",
				className,
			)}
			// The field being typed in keeps the focus, so its text is not applied before the reset
			onMouseDown={(e) => e.preventDefault()}
			onClick={onReset}
			onFocus={onFocus}
			onBlur={onBlur}
		>
			{FILTER_TEXT.reset}
		</button>
	);
}
