import { Check } from "lucide-react";
import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/Button";
import { GROUP_LABELS } from "../constants/eventNames";
import { METRICS } from "../constants/metrics";
import {
	GROUP_KEYS,
	type GroupKey,
	METRIC_KEYS,
	type MetricKey,
} from "../types";
import { groupByParam, parseGroupBy, toggleGroupKey } from "../utils/groupBy";
import { toggleMetricKey } from "../utils/summary";
import { FIELD_LABEL } from "./fieldStyles";
import { UpdatingSign } from "./UpdatingSign";

export const GROUP_TEXT = {
	legend: "Group by",
	keepOne: "Keep at least one.",
} as const;

export const COLUMNS_TEXT = {
	legend: "Columns",
	/** It has no button: it cannot be switched off. */
	always: "Revenue is always shown.",
} as const;

type ChoiceProps<K extends string> = {
	legend: string;
	keys: readonly K[];
	labelOf: (key: K) => string;
	pressed: readonly K[];
	onToggle: (key: K) => void;
	/** The last pressed one stays; `hint` says why, instead of a button silently disabled. */
	keepOne?: boolean;
	hint: string;
	children?: ReactNode;
};

/** A row of on/off buttons with one line under it. */
function ToggleRow<K extends string>(props: ChoiceProps<K>) {
	const { legend, keys, labelOf, pressed, onToggle, keepOne, hint } = props;
	const hintId = useId();
	return (
		<fieldset className="min-w-0">
			<legend className={FIELD_LABEL}>{legend}</legend>
			<div className="flex flex-wrap gap-2">
				{keys.map((key) => {
					const isPressed = pressed.includes(key);
					const locked = keepOne && isPressed && pressed.length === 1;
					return (
						<Button
							key={key}
							variant="toggle"
							size="sm"
							aria-pressed={isPressed}
							aria-disabled={locked || undefined}
							aria-describedby={locked ? hintId : undefined}
							onClick={() => {
								if (!locked) onToggle(key);
							}}
						>
							{/* Pressed is shown by a mark too, not by colour alone (WCAG 1.4.1) */}
							{isPressed && <Check aria-hidden="true" className="size-4" />}
							{labelOf(key)}
						</Button>
					);
				})}
			</div>
			{/* The line keeps its height, so no text moves the table */}
			<div className="mt-1 flex min-h-5 items-center gap-x-3 text-xs text-muted">
				<span id={hintId}>{hint}</span>
				{props.children}
			</div>
		</fieldset>
	);
}

export type ControlsProps = {
	groupBy: string;
	setGroupBy: (v: string) => void;
	/** The metrics the table has a column for. */
	metrics: MetricKey[];
	setMetrics: (metrics: MetricKey[]) => void;
	/** New rows for these choices are on their way: said right under Group by. */
	updating?: boolean;
	/** The saved-views block and the filter fields; the page owns them, Controls only places them. */
	savedViews: ReactNode;
	filters: ReactNode;
};

/** What the table under it shows. The filters count for the whole page, the rest only here. */
export function Controls(props: ControlsProps) {
	const { groupBy, setGroupBy, metrics, setMetrics, updating } = props;
	const groupKeys = parseGroupBy(groupBy);
	const toggleGroup = (key: GroupKey) =>
		setGroupBy(groupByParam(toggleGroupKey(groupKeys, key)));

	return (
		<div className="space-y-3">
			{props.savedViews}
			{props.filters}
			<div className="flex flex-wrap gap-x-8 gap-y-1">
				<ToggleRow
					legend={GROUP_TEXT.legend}
					keys={GROUP_KEYS}
					labelOf={(key) => GROUP_LABELS[key]}
					pressed={groupKeys}
					onToggle={toggleGroup}
					keepOne
					hint={groupKeys.length === 1 ? GROUP_TEXT.keepOne : ""}
				>
					{updating && <UpdatingSign />}
				</ToggleRow>
				<ToggleRow
					legend={COLUMNS_TEXT.legend}
					keys={METRIC_KEYS}
					labelOf={(key) => METRICS[key].label}
					pressed={metrics}
					onToggle={(key) => setMetrics(toggleMetricKey(metrics, key))}
					hint={COLUMNS_TEXT.always}
				/>
			</div>
		</div>
	);
}

export default Controls;
