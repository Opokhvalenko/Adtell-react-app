import { LoaderCircle, Save, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/Button";
import { TEXT_BUTTON_CLASSES } from "@/components/ui/textButton";
import { SignInAgain } from "@/features/auth/SignInAgain";
import { isSessionExpired } from "@/lib/requestError";
import { useAuth } from "@/store/auth";
import { type SavedView, savedViewsErrorMessage } from "../savedViewsApi";
import { SAVED_VIEWS_TEXT } from "../savedViewsText";
import { METRIC_KEYS, type MetricKey } from "../types";
import { useSavedViews } from "../useSavedViews";
import { parseGroupBy } from "../utils/groupBy";
import {
	checkViewName,
	effectiveViewName,
	viewNameKey,
} from "../utils/viewName";
import { FIELD, FIELD_LABEL } from "./fieldStyles";

type SavedViewsControlsProps = {
	/** What Save stores: the metrics and Group by on screen. */
	metrics: MetricKey[];
	groupBy: string;
	/** Applies a loaded view to the page. */
	onLoad: (view: SavedView) => void;
};

/** `signIn`: a write found the session gone, so «Sign in» stands beside the text. */
type Notice = { text: string; error: boolean; signIn?: boolean };
type Pressed = "save" | "delete" | null;

const NO_NOTICE: Notice = { text: "", error: false };

function sameKeys(a: readonly string[], b: readonly string[]): boolean {
	return a.length === b.length && a.every((key, i) => key === b[i]);
}

/** Load, name, save and delete views of the Statistics filters, stored in the account. */
export function SavedViewsControls(props: SavedViewsControlsProps) {
	// Another account must not see this one's name field, line or loaded view
	const userId = useAuth((s) => s.userId);
	return <SavedViewsBlock key={userId ?? ""} {...props} />;
}

function SavedViewsBlock({
	metrics,
	groupBy,
	onLoad,
}: SavedViewsControlsProps) {
	const { query, views, saveView, deleteView, writing, isWriting } =
		useSavedViews();
	const [viewName, setViewName] = useState("");
	const [nameError, setNameError] = useState<string | null>(null);
	const [loadedViewId, setLoadedViewId] = useState<string | null>(null);
	const [notice, setNotice] = useState<Notice>(NO_NOTICE);
	const [pressed, setPressed] = useState<Pressed>(null);
	const [deleteHint, setDeleteHint] = useState(false);
	const nameRef = useRef<HTMLInputElement>(null);
	// A load while a delete runs must survive its answer
	const loadedRef = useRef(loadedViewId);
	loadedRef.current = loadedViewId;
	// Counts loads and name edits, so a save answer does not take over what the user picked since
	const editsRef = useRef(0);
	const nameErrorId = useId();
	const saveReasonId = useId();
	const deleteHintId = useId();

	const groupKeys = parseGroupBy(groupBy);
	const metricKeys = METRIC_KEYS.filter((key) => metrics.includes(key));
	// The select shows the loaded view only while the filters on screen are still its keys
	const shownView = views?.find(
		(v) =>
			v.id === loadedViewId &&
			sameKeys(v.groupBy, groupKeys) &&
			sameKeys(v.metrics, metricKeys),
	);

	let saveReason: string | null = null;
	if (views === undefined) {
		saveReason = query.isError
			? SAVED_VIEWS_TEXT.unavailable
			: SAVED_VIEWS_TEXT.stillLoading;
	}
	const saveBlocked = saveReason !== null || writing;
	const deleteBlocked = shownView === undefined || writing;
	const showDeleteHint = deleteHint && shownView === undefined;
	// A failed background reload keeps the list usable; its line stays next to any write result
	const loadFailed = query.isError;
	// A reload cannot bring a dead session back: the line offers Sign in instead of Try again
	const loadExpired = loadFailed && isSessionExpired(query.error);
	// Any reload while the error shows: Try again waits for it (one request at a time)
	const reloading = loadFailed && query.isFetching;
	// Only a reload the user asked for clears the text, so its failure is announced again; a
	// focus reload keeps the text on screen and says nothing new
	const [retryPressed, setRetryPressed] = useState(false);
	const hideLoadError = reloading && retryPressed;

	let placeholder: string = SAVED_VIEWS_TEXT.load;
	if (views === undefined && !query.isError) {
		placeholder = SAVED_VIEWS_TEXT.loading;
	} else if (views?.length === 0) {
		placeholder = SAVED_VIEWS_TEXT.empty;
	}
	const deleteLabel = shownView
		? SAVED_VIEWS_TEXT.deleteNamed(shownView.name)
		: SAVED_VIEWS_TEXT.deleteView;

	function load(id: string) {
		const view = views?.find((v) => v.id === id);
		if (!view) return;
		onLoad(view);
		setViewName(view.name);
		setLoadedViewId(view.id);
		// A tap on the blocked Delete leaves no blur or mouseleave to clear its hint
		setDeleteHint(false);
		setNameError(null);
		setNotice(NO_NOTICE);
		editsRef.current += 1;
	}

	async function save() {
		// `isWriting`: a second press in the same tick must not touch the running one's spinner
		if (saveBlocked || isWriting()) return;
		const name = effectiveViewName(viewName);
		const problem = checkViewName(name);
		if (problem) {
			// The mark and its text are on the field before focus lands, so a screen reader reads them
			flushSync(() => setNameError(problem));
			nameRef.current?.focus();
			return;
		}
		setNameError(null);
		setNotice(NO_NOTICE);
		setPressed("save");
		const edits = editsRef.current;
		const outcome = await saveView({
			name,
			groupBy: groupKeys,
			metrics: metricKeys,
		});
		setPressed(null);
		if (outcome.kind === "ignored") return;
		if (outcome.kind === "failed") {
			setNotice({
				text: outcome.message,
				error: true,
				signIn: outcome.signIn === true,
			});
			return;
		}
		if (editsRef.current === edits) {
			setLoadedViewId(outcome.id);
			// The field shows the name that was sent, as after a load; with no view shown it keeps the text
			if (outcome.id !== null) setViewName(name);
		}
		setNotice({
			text: outcome.updated
				? SAVED_VIEWS_TEXT.updated(name)
				: SAVED_VIEWS_TEXT.saved(name),
			error: false,
		});
	}

	async function remove() {
		// An aria-disabled button still gets the press: say why (a tap neither focuses nor hovers)
		if (shownView === undefined) {
			setDeleteHint(true);
			return;
		}
		if (writing || isWriting()) return;
		const view = shownView;
		setNotice(NO_NOTICE);
		setPressed("delete");
		const outcome = await deleteView(view.id);
		setPressed(null);
		if (outcome.kind === "ignored") return;
		if (outcome.kind === "failed") {
			setNotice({
				text: outcome.message,
				error: true,
				signIn: outcome.signIn === true,
			});
			return;
		}
		// A pointer still over the button (no blur after a click in Safari) must not bring the hint
		setDeleteHint(false);
		if (loadedRef.current === view.id) {
			setLoadedViewId(null);
			// Only the deleted view's own name goes: a name typed for the next save stays
			setViewName((current) =>
				viewNameKey(effectiveViewName(current)) === viewNameKey(view.name)
					? ""
					: current,
			);
			nameRef.current?.focus();
		}
		setNotice({ text: SAVED_VIEWS_TEXT.deleted(view.name), error: false });
	}

	return (
		<div
			data-testid="saved-views"
			className="flex w-full min-w-0 flex-col gap-1 sm:w-auto"
		>
			{/* Phone: the select has its own full-width row, so «Load a view» is never cut; from
			    `sm` all fields share one row */}
			<div className="flex w-full min-w-0 flex-col gap-2 sm:w-auto sm:flex-row sm:items-end">
				<label className="block w-full min-w-0 sm:w-44">
					<span className={FIELD_LABEL}>{SAVED_VIEWS_TEXT.label}</span>
					<select
						className={`${FIELD} pr-8`}
						disabled={views === undefined}
						onChange={(e) => load(e.target.value)}
						value={shownView?.id ?? ""}
					>
						<option value="" disabled>
							{placeholder}
						</option>
						{views?.map((v) => (
							<option key={v.id} value={v.id}>
								{v.name}
							</option>
						))}
					</select>
				</label>
				<div className="flex w-full min-w-0 items-end gap-2 sm:w-auto">
					<input
						ref={nameRef}
						aria-label={SAVED_VIEWS_TEXT.nameLabel}
						placeholder={SAVED_VIEWS_TEXT.namePlaceholder}
						className={`${FIELD} min-w-0 flex-1 sm:w-32 sm:flex-none`}
						value={viewName}
						aria-invalid={nameError !== null || undefined}
						aria-describedby={nameError !== null ? nameErrorId : undefined}
						onChange={(e) => {
							setViewName(e.target.value);
							setNameError(null);
							setNotice(NO_NOTICE);
							editsRef.current += 1;
						}}
					/>
					<Button
						size="sm"
						className="shrink-0"
						aria-disabled={saveBlocked || undefined}
						aria-busy={pressed === "save" || undefined}
						aria-describedby={saveReason !== null ? saveReasonId : undefined}
						onClick={() => void save()}
					>
						{pressed === "save" ? (
							<LoaderCircle
								aria-hidden="true"
								className="size-4 animate-spin"
							/>
						) : (
							<Save aria-hidden="true" className="size-4" />
						)}
						{SAVED_VIEWS_TEXT.save}
					</Button>
					<Button
						size="icon"
						variant="dangerQuiet"
						aria-label={deleteLabel}
						title={deleteLabel}
						aria-disabled={deleteBlocked || undefined}
						aria-busy={pressed === "delete" || undefined}
						aria-describedby={showDeleteHint ? deleteHintId : undefined}
						onClick={() => void remove()}
						onFocus={() => setDeleteHint(true)}
						onBlur={() => setDeleteHint(false)}
						onMouseEnter={() => setDeleteHint(true)}
						onMouseLeave={() => setDeleteHint(false)}
					>
						{pressed === "delete" ? (
							<LoaderCircle
								aria-hidden="true"
								className="size-4 animate-spin"
							/>
						) : (
							<Trash2 aria-hidden="true" className="size-4" />
						)}
					</Button>
				</div>
			</div>
			{/* Two lines kept, and a result shows at most two, so a message never moves the table.
			    `w-0 min-w-full`: a long name wraps here instead of widening the block */}
			<div className="min-h-8 w-0 min-w-full text-xs">
				{nameError !== null && (
					<p id={nameErrorId} className="text-danger">
						{nameError}
					</p>
				)}
				{saveReason !== null && (
					<p id={saveReasonId} className="text-muted">
						{saveReason}
					</p>
				)}
				{showDeleteHint && (
					<p id={deleteHintId} className="text-muted">
						{SAVED_VIEWS_TEXT.deleteHint}
					</p>
				)}
				{/* Sign in beside the line, not under it: the block grows to the taller of the two,
				    so the table stays put; outside the status, so it is not read out with the text */}
				<div className="flex items-start gap-2">
					{/* Clamped on screen only: a screen reader still reads the whole text */}
					<p
						role="status"
						className={`min-w-0 flex-1 line-clamp-2 wrap-anywhere ${notice.error ? "text-danger" : "text-muted"}`}
					>
						{notice.text}
					</p>
					{/* One Sign in: the load line below offers it when the list also found the session gone */}
					{notice.signIn && !loadExpired && (
						<span className="shrink-0">
							<SignInAgain variant="link" />
						</span>
					)}
				</div>
				<div className="flex items-center gap-2">
					{/* Always mounted: a live region inserted with its text is often not announced */}
					<p aria-live="polite" className="text-danger">
						{/* Empty while Try again runs, so a second failure is announced again */}
						{loadFailed && !hideLoadError
							? savedViewsErrorMessage(query.error, "load")
							: ""}
					</p>
					{loadExpired && <SignInAgain variant="link" />}
					{loadFailed && !loadExpired && (
						<button
							type="button"
							className={TEXT_BUTTON_CLASSES}
							// The error stays until a reload succeeds: say it runs, and send one at a time
							aria-disabled={reloading || undefined}
							aria-busy={reloading || undefined}
							onClick={() => {
								if (reloading) return;
								setRetryPressed(true);
								void query.refetch().finally(() => setRetryPressed(false));
							}}
						>
							{SAVED_VIEWS_TEXT.retry}
						</button>
					)}
				</div>
			</div>
		</div>
	);
}
