import type { Ref } from "react";
import {
	adapterLabel,
	eventLabel,
	LABELLED_ADAPTERS,
	LABELLED_EVENTS,
} from "../constants/eventNames";
import { FIELD, FIELD_LABEL } from "./fieldStyles";
import { FILTER_TEXT } from "./filterText";
import { TypedFilters, type TypedFiltersProps } from "./TypedFilters";

type ListFilterProps = {
	label: string;
	value: string | undefined;
	names: readonly string[];
	toLabel: (raw: string) => string;
	onChange: (value: string | undefined) => void;
	selectRef?: Ref<HTMLSelectElement>;
};

/** One known value, or All. */
function ListFilter(props: ListFilterProps) {
	const { label, value, names, toLabel, onChange } = props;
	return (
		<label className="block min-w-0">
			<span className={FIELD_LABEL}>{label}</span>
			<select
				ref={props.selectRef}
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

type ValueFiltersProps = TypedFiltersProps & {
	/** The first filter: it takes the focus after a reset. */
	firstRef?: Ref<HTMLSelectElement>;
};

/** Filters by value: the backend applies them, so they count all rows and go into the file too. */
export function ValueFilters({ firstRef, ...typed }: ValueFiltersProps) {
	const { filters, onChange } = typed;
	return (
		<div className="grid grid-cols-2 gap-3 md:grid-cols-5">
			<ListFilter
				selectRef={firstRef}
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
			<TypedFilters {...typed} />
		</div>
	);
}
