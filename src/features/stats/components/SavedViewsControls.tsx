import { Save } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { MetricKey } from "../types";
import { type SavedView, useSavedViews } from "../useSavedViews";
import { FIELD, FIELD_LABEL } from "./fieldStyles";

export const SAVED_VIEWS_TEXT = {
	label: "Saved views",
	load: "Load a view",
	empty: "No views yet",
	nameLabel: "New view name",
	namePlaceholder: "View name",
	save: "Save",
	defaultName: "Default",
} as const;

type SavedViewsControlsProps = {
	/** What Save stores: the metrics and Group by on screen. */
	metrics: MetricKey[];
	groupBy: string;
	/** Applies a loaded view to the page. */
	onLoad: (view: SavedView) => void;
};

/** Load, name and save a view of the Statistics filters. */
export function SavedViewsControls({
	metrics,
	groupBy,
	onLoad,
}: SavedViewsControlsProps) {
	const { names, saveView, getView } = useSavedViews();
	const [viewName, setViewName] = useState("");

	function save() {
		const name = viewName.trim() || SAVED_VIEWS_TEXT.defaultName;
		saveView({ name, metrics, groupBy });
	}

	function load(name: string) {
		const view = getView(name);
		if (!view) return;
		onLoad(view);
		setViewName(view.name);
	}

	return (
		<div className="flex w-full min-w-0 items-end gap-2 sm:w-auto">
			<label className="block min-w-0 flex-1 sm:w-36 sm:flex-none">
				<span className={FIELD_LABEL}>{SAVED_VIEWS_TEXT.label}</span>
				<select
					className={`${FIELD} pr-8`}
					onChange={(e) => load(e.target.value)}
					value=""
				>
					<option value="" disabled>
						{names.length ? SAVED_VIEWS_TEXT.load : SAVED_VIEWS_TEXT.empty}
					</option>
					{names.map((n) => (
						<option key={n} value={n}>
							{n}
						</option>
					))}
				</select>
			</label>
			<input
				aria-label={SAVED_VIEWS_TEXT.nameLabel}
				placeholder={SAVED_VIEWS_TEXT.namePlaceholder}
				className={`${FIELD} min-w-0 flex-1 sm:w-32 sm:flex-none`}
				value={viewName}
				onChange={(e) => setViewName(e.target.value)}
			/>
			<Button size="sm" className="shrink-0" onClick={save}>
				<Save aria-hidden="true" className="size-4" />
				{SAVED_VIEWS_TEXT.save}
			</Button>
		</div>
	);
}
