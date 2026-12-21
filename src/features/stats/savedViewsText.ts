import { BUSY_TEXT } from "@/lib/requestError";
import { STATS_ERROR_TEXT } from "./api";

/** Texts of the saved-views block on Statistics. */
export const SAVED_VIEWS_TEXT = {
	label: "Saved views",
	load: "Load a view",
	loading: "Loading views…",
	empty: "No views yet",
	nameLabel: "New view name",
	namePlaceholder: "View name",
	save: "Save",
	deleteView: "Delete view",
	deleteNamed: (name: string) => `Delete view "${name}"`,
	deleteHint: "Load a view to delete it.",
	stillLoading: "Saved views are still loading.",
	unavailable: "Saved views are unavailable.",
	retry: "Try again",
	saved: (name: string) => `View "${name}" saved.`,
	updated: (name: string) => `View "${name}" updated.`,
	deleted: (name: string) => `View "${name}" deleted.`,
} as const;

/** Failed saved-views requests; the server's own text is never shown. */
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
