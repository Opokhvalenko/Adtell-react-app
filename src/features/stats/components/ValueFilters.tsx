import { type KeyboardEvent, useId, useState } from "react";
import { cn } from "@/lib/cn";
import {
	adapterLabel,
	eventLabel,
	GROUP_LABELS,
	LABELLED_ADAPTERS,
	LABELLED_EVENTS,
} from "../constants/eventNames";
import type { StatsFilters } from "../types";
import {
	CPM_FIELD_LABELS,
	CPM_FILTER_TEXT,
	type CpmField,
	readCpmRange,
} from "../utils/cpmFilter";
import { FIELD, FIELD_LABEL } from "./fieldStyles";

export const FILTER_TEXT = {
	event: GROUP_LABELS.event,
	adapter: GROUP_LABELS.adapter,
	creativeId: GROUP_LABELS.creativeId,
	all: "All",
	any: "Any",
} as const;

/** The longest creative ID the backend stores, in whole characters: an emoji is one, not two. */
const MAX_CREATIVE_ID_CHARS = 128;
const CPM_FIELDS: readonly CpmField[] = ["from", "to"];

type ListFilterProps = {
	label: string;
	value: string | undefined;
	names: readonly string[];
	toLabel: (raw: string) => string;
	onChange: (value: string | undefined) => void;
};

/** One known value, or All. */
function ListFilter(props: ListFilterProps) {
	const { label, value, names, toLabel, onChange } = props;
	return (
		<label className="block min-w-0">
			<span className={FIELD_LABEL}>{label}</span>
			<select
				className={`${FIELD} pr-8`}
				value={value ?? ""}
				onChange={(e) => onChange(e.target.value || undefined)}
			>
				<option value="">{FILTER_TEXT.all}</option>
				{names.map((name) => (
					<option key={name} value={name}>
						{toLabel(name)}
					</option>
				))}
			</select>
		</label>
	);
}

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

type ValueFiltersProps = {
	filters: StatsFilters;
	/** Only the changed filters; `undefined` takes one away. */
	onChange: (changed: StatsFilters) => void;
};

/** Filters by value: the backend applies them, so they count all rows and go into the file too. */
export function ValueFilters({ filters, onChange }: ValueFiltersProps) {
	const [creativeId, setCreativeId] = useState("");
	const [cpm, setCpm] = useState({ from: "", to: "" });
	const [cpmError, setCpmError] = useState<{
		error: string;
		wrong: CpmField[];
	} | null>(null);
	const cpmLineId = useId();

	function typeCpm(field: CpmField, text: string) {
		setCpm((previous) => ({ ...previous, [field]: text }));
		setCpmError(null);
	}

	function applyCpm() {
		const range = readCpmRange(cpm.from, cpm.to);
		if ("error" in range) setCpmError(range);
		else onChange(range.filter);
	}

	const isWrong = (field: CpmField) => cpmError?.wrong.includes(field) ?? false;

	return (
		<div>
			<div className="grid grid-cols-2 gap-3 md:grid-cols-5">
				<ListFilter
					label={FILTER_TEXT.event}
					value={filters.event}
					names={LABELLED_EVENTS}
					toLabel={eventLabel}
					onChange={(event) => onChange({ event })}
				/>
				<ListFilter
					label={FILTER_TEXT.adapter}
					value={filters.adapter}
					names={LABELLED_ADAPTERS}
					toLabel={adapterLabel}
					onChange={(adapter) => onChange({ adapter })}
				/>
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
						describedBy={
							cpmError === null || isWrong(field) ? cpmLineId : undefined
						}
						onType={(text) => typeCpm(field, text)}
						onApply={applyCpm}
					/>
				))}
			</div>
			{/* Two lines kept on a phone, where the longest message wraps, so it never moves the table */}
			<p
				id={cpmLineId}
				aria-live="polite"
				className={`mt-1 min-h-8 text-xs md:min-h-4 md:text-right ${cpmError ? "text-danger" : "text-muted"}`}
			>
				{cpmError?.error ?? CPM_FILTER_TEXT.hint}
			</p>
		</div>
	);
}
