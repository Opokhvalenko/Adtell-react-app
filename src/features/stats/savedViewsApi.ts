import { ANALYTICS_SAVED_VIEWS } from "@/config/analytics";
import { apiFetch } from "@/lib/http";
import { isRecord } from "@/lib/isRecord";
import {
	BUSY_TEXT,
	HTTP_BAD_REQUEST,
	HTTP_CONFLICT,
	HTTP_NOT_FOUND,
	HTTP_TOO_MANY,
	HTTP_UNAUTHORIZED,
	RequestError,
} from "@/lib/requestError";
import { reportError } from "@/reporting/errors";
import { STATS_ERROR_TEXT } from "./api";
import {
	GROUP_KEYS,
	type GroupKey,
	METRIC_KEYS,
	type MetricKey,
} from "./types";

/** One saved view of the account, as the page uses it: keys known and in canonical order. */
export type SavedView = {
	id: string;
	name: string;
	groupBy: GroupKey[];
	metrics: MetricKey[];
};

/** What Save sends. */
export type SavedViewInput = Omit<SavedView, "id">;

/** Status of an answer that arrived but was not the shape this page reads. */
export const BAD_SHAPE = 0;

/** Why a 409 came: the account is full, or the name is taken (also any 409 we cannot read). */
export type ConflictKind = "limit" | "nameTaken";

/** The backend's limit message starts with this; its text is never shown. */
const LIMIT_PREFIX = "Limit reached";

/** A failed saved-views request; the UI maps it to its own text, never the server's. */
export class SavedViewsRequestError extends RequestError {
	constructor(
		status: number,
		readonly conflict: ConflictKind | null = null,
	) {
		super(status, "Saved views");
		this.name = "SavedViewsRequestError";
	}
}

/** Known keys only, once each, in `known` order (the column order). */
function knownKeys<K extends string>(
	known: readonly K[],
	value: readonly unknown[],
): K[] {
	return known.filter((key) => value.includes(key));
}

const DEFAULT_GROUP: GroupKey[] = ["day"];

/** Keeps the fields the page reads; `null` when one is missing or the wrong type. */
export function toSavedView(v: unknown): SavedView | null {
	if (!isRecord(v)) return null;
	const { id, name, groupBy, metrics } = v;
	if (
		typeof id !== "string" ||
		id === "" ||
		typeof name !== "string" ||
		name === "" ||
		!Array.isArray(groupBy) ||
		!Array.isArray(metrics)
	) {
		return null;
	}
	const groups = knownKeys(GROUP_KEYS, groupBy);
	return {
		id,
		name,
		// The backend always groups by something; a view of only unknown keys groups by day
		groupBy: groups.length > 0 ? groups : [...DEFAULT_GROUP],
		metrics: knownKeys(METRIC_KEYS, metrics),
	};
}

function viewUrl(id: string): string {
	return `${ANALYTICS_SAVED_VIEWS}/${encodeURIComponent(id)}`;
}

/** The body Save sends: three fields, keys canonical and unique. */
function toBody(input: SavedViewInput): string {
	return JSON.stringify({
		name: input.name,
		groupBy: knownKeys(GROUP_KEYS, input.groupBy),
		metrics: knownKeys(METRIC_KEYS, input.metrics),
	});
}

async function conflictOf(res: Response): Promise<ConflictKind> {
	const body: unknown = await res.json().catch(() => null);
	const error = isRecord(body) ? body.error : null;
	return typeof error === "string" && error.startsWith(LIMIT_PREFIX)
		? "limit"
		: "nameTaken";
}

async function failure(res: Response): Promise<SavedViewsRequestError> {
	return res.status === HTTP_CONFLICT
		? new SavedViewsRequestError(res.status, await conflictOf(res))
		: new SavedViewsRequestError(res.status);
}

/** The account's views in the server's order (oldest first); a repeated id keeps the first. */
export async function fetchSavedViews(): Promise<SavedView[]> {
	const res = await apiFetch(ANALYTICS_SAVED_VIEWS);
	if (!res.ok) throw await failure(res);
	const data: unknown = await res.json().catch(() => null);
	if (!isRecord(data) || !Array.isArray(data.items)) {
		// The body stays out of the report
		reportError(new Error("Saved views: answer with an unexpected shape"), {
			where: "fetchSavedViews",
		});
		throw new SavedViewsRequestError(BAD_SHAPE);
	}
	const seen = new Set<string>();
	const views: SavedView[] = [];
	for (const item of data.items) {
		const view = toSavedView(item);
		if (!view || seen.has(view.id)) continue;
		seen.add(view.id);
		views.push(view);
	}
	const skipped = data.items.length - views.length;
	// Only the count: view names are user input and stay out of error reports
	if (skipped > 0) {
		reportError(
			new Error("Saved views: items with an unexpected shape skipped"),
			{
				where: "fetchSavedViews",
				skipped,
			},
		);
	}
	return views;
}

async function send(
	url: string,
	method: "POST" | "PUT",
	input: SavedViewInput,
): Promise<SavedView | null> {
	const res = await apiFetch(url, {
		method,
		headers: { "content-type": "application/json" },
		body: toBody(input),
	});
	if (!res.ok) throw await failure(res);
	return toSavedView(await res.json().catch(() => null));
}

/** Adds a view. `null`: it was saved but the answer could not be read, so reload the list. */
export function createSavedView(
	input: SavedViewInput,
): Promise<SavedView | null> {
	return send(ANALYTICS_SAVED_VIEWS, "POST", input);
}

/** Replaces a view. `null`: it was saved but the answer could not be read, so reload the list. */
export function updateSavedView(
	id: string,
	input: SavedViewInput,
): Promise<SavedView | null> {
	return send(viewUrl(id), "PUT", input);
}

/**
 * No body and no `Content-Type` (the backend refuses an empty JSON body). 404 counts as done:
 * the view is already gone, which is what was asked.
 */
export async function deleteSavedView(id: string): Promise<void> {
	const res = await apiFetch(viewUrl(id), { method: "DELETE" });
	if (res.ok || res.status === HTTP_NOT_FOUND) return;
	throw new SavedViewsRequestError(res.status);
}

export const SAVED_VIEWS_ERROR_TEXT = {
	session: STATS_ERROR_TEXT.session,
	busy: BUSY_TEXT,
	loadFailed: "Could not load saved views. Try again.",
	saveFailed: "Could not save the view. Try again.",
	deleteFailed: "Could not delete the view. Try again.",
	notAccepted: "This name is not accepted. Try other characters.",
	limit:
		"You have reached the limit of saved views. Delete one to add another.",
	nameTaken:
		"A view with this name already exists. Press Save again to replace it.",
	gone: "This view no longer exists. Press Save to add it again.",
} as const;

export type SavedViewsAction = "load" | "save" | "delete";

const FAILED_TEXT: Record<SavedViewsAction, string> = {
	load: SAVED_VIEWS_ERROR_TEXT.loadFailed,
	save: SAVED_VIEWS_ERROR_TEXT.saveFailed,
	delete: SAVED_VIEWS_ERROR_TEXT.deleteFailed,
};

/** The text for a failed request; the server's own text is never shown. */
export function savedViewsErrorMessage(
	error: unknown,
	action: SavedViewsAction,
): string {
	if (!(error instanceof SavedViewsRequestError)) return FAILED_TEXT[action];
	const { status, conflict } = error;
	if (status === HTTP_UNAUTHORIZED) return SAVED_VIEWS_ERROR_TEXT.session;
	if (status === HTTP_TOO_MANY) return SAVED_VIEWS_ERROR_TEXT.busy;
	if (action !== "save") return FAILED_TEXT[action];
	if (status === HTTP_BAD_REQUEST) return SAVED_VIEWS_ERROR_TEXT.notAccepted;
	if (status === HTTP_NOT_FOUND) return SAVED_VIEWS_ERROR_TEXT.gone;
	if (conflict === "limit") return SAVED_VIEWS_ERROR_TEXT.limit;
	if (conflict === "nameTaken") return SAVED_VIEWS_ERROR_TEXT.nameTaken;
	return FAILED_TEXT[action];
}
