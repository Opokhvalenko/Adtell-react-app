import { type KeyboardEvent, useId, useState } from "react";
import { cn } from "@/lib/cn";
import type { StatsFilters } from "../types";
import {
	CPM_FIELD_LABELS,
	CPM_FILTER_TEXT,
	type CpmField,
	readCpmRange,
} from "../utils/cpmFilter";
import { MAX_CREATIVE_ID_CHARS } from "../utils/statsView";
import { FIELD, FIELD_LABEL } from "./fieldStyles";
import { FILTER_TEXT } from "./filterText";

const CPM_FIELDS: readonly CpmField[] = ["from", "to"];

type TextFilterProps = {
	label: string;
	value: string;
	onType: (text: string) => void;
	/** Enter, or leaving the field: a request per letter would hit the rate limit. */
	onApply: () => void;
	inputMode?: "decimal";
	invalid?: boolean;
	describedBy?: string;
};

function TextFilter(props: TextFilterProps) {
	const { label, value, onType, onApply, invalid = false } = props;
	function applyOnEnter(e: KeyboardEvent) {
		if (e.key === "Enter") onApply();
	}
	return (
		<label className="block min-w-0">
			<span className={FIELD_LABEL}>{label}</span>
			<input
				className={cn(FIELD, invalid && "border-danger")}
				value={value}
				placeholder={FILTER_TEXT.any}
				autoComplete="off"
				spellCheck={false}
				inputMode={props.inputMode}
				aria-invalid={invalid || undefined}
				aria-describedby={props.describedBy}
				onChange={(e) => onType(e.target.value)}
				onKeyDown={applyOnEnter}
				onBlur={onApply}
			/>
		</label>
	);
}

/**
 * The text of a field: the applied filter until the reader types. When the filter changes, by this
 * field or from outside (Back, a link), the text follows it.
 */
function useFieldText<T>(applied: T) {
	const appliedKey = JSON.stringify(applied);
	const [text, setText] = useState(applied);
	const [seenKey, setSeenKey] = useState(appliedKey);
	// Set while rendering, so the old text is never painted beside the new filter
	if (seenKey !== appliedKey) {
		setSeenKey(appliedKey);
		setText(applied);
	}
	return [text, setText] as const;
}

type CpmText = {
	from: string;
	to: string;
	/** Why the text was not applied. */
	problem?: { error: string; wrong: CpmField[] };
};

type TypedFiltersProps = {
	filters: StatsFilters;
	/** Only the changed filters; `undefined` takes one away. */
	onChange: (changed: StatsFilters) => void;
};

/** The filters that are typed: creative ID and the two prices, cells of the grid around them. */
export function TypedFilters({ filters, onChange }: TypedFiltersProps) {
	const [creativeId, setCreativeId] = useFieldText(filters.creativeId ?? "");
	const [cpm, setCpm] = useFieldText<CpmText>({
		from: `${filters.cpmMin ?? ""}`,
		to: `${filters.cpmMax ?? ""}`,
	});
	const { problem } = cpm;
	const cpmLineId = useId();

	function applyCpm() {
		const range = readCpmRange(cpm.from, cpm.to);
		if ("error" in range) setCpm({ ...cpm, problem: range });
		else onChange(range.filter);
	}

	const isWrong = (field: CpmField) => problem?.wrong.includes(field) ?? false;

	return (
		<>
			<div className="col-span-2 md:col-span-1">
				<TextFilter
					label={FILTER_TEXT.creativeId}
					value={creativeId}
					// Not `maxLength`: it counts an emoji as two and would cut a stored ID
					onType={(text) =>
						setCreativeId(
							Array.from(text).slice(0, MAX_CREATIVE_ID_CHARS).join(""),
						)
					}
					onApply={() =>
						onChange({ creativeId: creativeId.trim() || undefined })
					}
				/>
			</div>
			{CPM_FIELDS.map((field) => (
				<TextFilter
					key={field}
					label={CPM_FIELD_LABELS[field]}
					value={cpm[field]}
					inputMode="decimal"
					invalid={isWrong(field)}
					// The hint is about both fields, an error only about the wrong ones
					describedBy={!problem || isWrong(field) ? cpmLineId : undefined}
					onType={(text) =>
						setCpm({ ...cpm, [field]: text, problem: undefined })
					}
					onApply={applyCpm}
				/>
			))}
			{/* Two lines kept on a phone, where the longest message wraps, so it never moves the
			    table. The margin leaves 4 px of the grid's gap */}
			<p
				id={cpmLineId}
				aria-live="polite"
				className={cn(
					"col-span-full -mt-2 min-h-8 text-xs md:min-h-4 md:text-right",
					problem ? "text-danger" : "text-muted",
				)}
			>
				{problem?.error ?? CPM_FILTER_TEXT.hint}
			</p>
		</>
	);
}
