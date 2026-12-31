import {
	type FocusEvent,
	type KeyboardEvent,
	type Ref,
	useId,
	useRef,
	useState,
} from "react";
import { cn } from "@/lib/cn";
import { countFilters, type StatsFilters } from "../types";
import {
	CPM_FIELD_LABELS,
	CPM_FILTER_TEXT,
	type CpmField,
	readCpmRange,
} from "../utils/cpmFilter";
import { MAX_CREATIVE_ID_CHARS } from "../utils/statsView";
import { FIELD, FIELD_LABEL } from "./fieldStyles";
import { FILTER_TEXT } from "./filterText";
import { ResetFilters } from "./ResetFilters";

const CPM_FIELDS: readonly CpmField[] = ["from", "to"];

type TextFilterProps = {
	label: string;
	value: string;
	placeholder?: string;
	onType: (text: string) => void;
	/** Enter, or leaving the field: a request per letter would hit the rate limit. */
	onApply: () => void;
	/** Before `onApply` when the field is left. */
	onLeave: (e: FocusEvent) => void;
	inputMode?: "decimal";
	invalid?: boolean;
	describedBy?: string;
};

function TextFilter(props: TextFilterProps) {
	const { label, value, onType, onApply, invalid = false } = props;
	function applyOnEnter(e: KeyboardEvent) {
		if (e.key === "Enter") onApply();
	}
	function applyOnLeave(e: FocusEvent) {
		props.onLeave(e);
		onApply();
	}
	return (
		<label className="block min-w-0">
			<span className={FIELD_LABEL}>{label}</span>
			<input
				className={cn(FIELD, invalid && "border-danger")}
				value={value}
				placeholder={props.placeholder ?? FILTER_TEXT.any}
				autoComplete="off"
				spellCheck={false}
				inputMode={props.inputMode}
				aria-invalid={invalid || undefined}
				aria-describedby={props.describedBy}
				onChange={(e) => onType(e.target.value)}
				onKeyDown={applyOnEnter}
				onBlur={applyOnLeave}
			/>
		</label>
	);
}

/**
 * The text of a field: the applied filter until the reader types. When the filter changes, by this
 * field or from outside (Back, a link), or is reset, the text follows it.
 */
function useFieldText<T>(applied: T, resetCount: number) {
	const appliedKey = JSON.stringify([applied, resetCount]);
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

/** Prices are compared, not letters: «2.0» for an applied 2 is applied. */
function isCpmApplied({ from, to }: CpmText, filters: StatsFilters): boolean {
	const range = readCpmRange(from, to);
	return (
		"filter" in range &&
		range.filter.cpmMin === filters.cpmMin &&
		range.filter.cpmMax === filters.cpmMax
	);
}

type FiltersLineProps = {
	id: string;
	/** «Press Enter» or an error. */
	message?: string;
	isError: boolean;
	/** From `md`, where the fields are one row: the columns the words stand under. */
	place: string;
	/** Missing when there is nothing to reset. */
	onReset?: () => void;
	resetRef: Ref<HTMLButtonElement>;
	onResetFocus: () => void;
	onResetBlur: (e: FocusEvent) => void;
};

/** Under the field the words are about; an error is too long for that and ends under the last one. */
const LINE_PLACE = {
	creativeId: "md:col-start-3 md:col-span-3",
	cpm: "md:col-start-4 md:col-span-2",
	error: "md:col-start-2 md:col-span-4 md:text-right",
} as const;

/** The line under the fields. It keeps its height, so no text or button moves the table. */
function FiltersLine(props: FiltersLineProps) {
	const { id, message, isError, onReset } = props;
	return (
		// Three lines on a phone, where the longest message wraps beside the button
		<div className="col-span-full -mt-2 flex min-h-13 items-start justify-between gap-3 text-xs md:grid md:min-h-6 md:grid-cols-5 pointer-coarse:mt-0 md:pointer-coarse:min-h-8">
			<p
				id={id}
				className={cn(
					"min-w-0 pt-1 pointer-coarse:pt-0 md:row-start-1",
					props.place,
					isError ? "text-danger" : "text-muted",
				)}
			>
				{/* The usual words are not read out each time a message goes away */}
				<span aria-live="polite">{message}</span>
				{!message && CPM_FILTER_TEXT.hint}
			</p>
			{/* A finger's 44 px reach up to the fields, so the words stand level with the text */}
			{onReset && (
				<ResetFilters
					ref={props.resetRef}
					onReset={onReset}
					onFocus={props.onResetFocus}
					onBlur={props.onResetBlur}
					className="md:col-start-1 md:row-start-1 md:justify-self-start pointer-coarse:-mt-3"
				/>
			)}
		</div>
	);
}

export type TypedFiltersProps = {
	filters: StatsFilters;
	/** Only the changed filters; `undefined` takes one away. */
	onChange: (changed: StatsFilters) => void;
	onReset: () => void;
	/** Another number: the typed text goes away too. */
	resetCount: number;
};

/** The filters that are typed: creative ID and the two prices, cells of the grid around them. */
export function TypedFilters(props: TypedFiltersProps) {
	const { filters, onChange, onReset, resetCount } = props;
	const [creativeId, setCreativeId] = useFieldText(
		filters.creativeId ?? "",
		resetCount,
	);
	const [cpm, setCpm] = useFieldText<CpmText>(
		{ from: `${filters.cpmMin ?? ""}`, to: `${filters.cpmMax ?? ""}` },
		resetCount,
	);
	const { problem } = cpm;
	const lineId = useId();
	const newCreativeId = creativeId.trim() || undefined;
	const idWaits = newCreativeId !== filters.creativeId;
	const cpmWaits = !isCpmApplied(cpm, filters);
	const hint = idWaits || cpmWaits ? FILTER_TEXT.pressEnter : undefined;

	const resetRef = useRef<HTMLButtonElement>(null);
	const [resetFocused, setResetFocused] = useState(false);
	const canReset =
		idWaits || cpmWaits || countFilters(filters) > 0 || resetFocused;
	/** Tab from the last field may take the last filter away: the button it goes to must stay. */
	const keepReset = (e: FocusEvent) =>
		setResetFocused(
			e.relatedTarget !== null && e.relatedTarget === resetRef.current,
		);
	function leaveReset(e: FocusEvent) {
		// Another window or tab is a blur too, but the focus comes back to the button
		if (document.activeElement !== e.currentTarget) setResetFocused(false);
	}

	function applyCpm() {
		const range = readCpmRange(cpm.from, cpm.to);
		if ("error" in range) setCpm({ ...cpm, problem: range });
		else onChange(range.filter);
	}

	const isWrong = (field: CpmField) => problem?.wrong.includes(field) ?? false;
	/** An error is only about the wrong fields, «Press Enter» only about the typed ones. */
	const isLineAbout = (field: CpmField) =>
		problem ? isWrong(field) : cpmWaits || !idWaits;

	const waitingPlace = idWaits ? "creativeId" : "cpm";
	const linePlace = problem ? "error" : waitingPlace;

	return (
		<>
			<div className="col-span-2 md:col-span-1">
				<TextFilter
					label={FILTER_TEXT.creativeId}
					value={creativeId}
					placeholder={FILTER_TEXT.exactId}
					describedBy={idWaits && !problem ? lineId : undefined}
					// Not `maxLength`: it counts an emoji as two and would cut a stored ID
					onType={(text) =>
						setCreativeId(
							Array.from(text).slice(0, MAX_CREATIVE_ID_CHARS).join(""),
						)
					}
					onApply={() => onChange({ creativeId: newCreativeId })}
					onLeave={keepReset}
				/>
			</div>
			{CPM_FIELDS.map((field) => (
				<TextFilter
					key={field}
					label={CPM_FIELD_LABELS[field]}
					value={cpm[field]}
					inputMode="decimal"
					invalid={isWrong(field)}
					describedBy={isLineAbout(field) ? lineId : undefined}
					onType={(text) =>
						setCpm({ ...cpm, [field]: text, problem: undefined })
					}
					onApply={applyCpm}
					onLeave={keepReset}
				/>
			))}
			<FiltersLine
				id={lineId}
				message={problem?.error ?? hint}
				isError={Boolean(problem)}
				onReset={canReset ? onReset : undefined}
				place={LINE_PLACE[linePlace]}
				resetRef={resetRef}
				onResetFocus={() => setResetFocused(true)}
				onResetBlur={leaveReset}
			/>
		</>
	);
}
