import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import type { StatsFilters } from "../types";

const PHONE_FILTERS_TEXT = {
	button: "Filters",
	/** Closed filters must not change the numbers unseen. */
	applied: (count: number) => `Filters (${count})`,
} as const;

type PhoneFiltersProps = {
	filters: StatsFilters;
	/** The filter fields. */
	children: ReactNode;
};

/** On a phone the filter fields stand behind one button; from `sm` they are always shown. */
export function PhoneFilters({ filters, children }: PhoneFiltersProps) {
	const [isOpen, setIsOpen] = useState(false);
	const fieldsId = useId();
	// A removed filter stays as an `undefined` key, and a price of 0 is a filter
	const count = Object.values(filters).filter((v) => v !== undefined).length;

	return (
		<div>
			<Button
				size="sm"
				className="sm:hidden"
				aria-expanded={isOpen}
				aria-controls={fieldsId}
				onClick={() => setIsOpen((open) => !open)}
			>
				{count > 0
					? PHONE_FILTERS_TEXT.applied(count)
					: PHONE_FILTERS_TEXT.button}
				<ChevronDown
					aria-hidden="true"
					className={cn("size-4", isOpen && "rotate-180")}
				/>
			</Button>
			{/* Hidden, not removed: typed text survives closing and turning the phone */}
			<div
				id={fieldsId}
				className={cn("max-sm:mt-3", !isOpen && "max-sm:hidden")}
			>
				{children}
			</div>
		</div>
	);
}
