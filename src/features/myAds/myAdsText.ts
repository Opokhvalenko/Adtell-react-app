import { NAV_TEXT } from "@/components/nav/navText";
import { BUSY_TEXT } from "@/lib/requestError";

export const MY_ADS_TEXT = {
	title: NAV_TEXT.myAds,
	subtitle: "Pause, resume or delete the ads you created.",
	limitHint:
		"Only deleting an ad frees a place under your ad limit. A paused ad still counts.",
	loading: "Loading your ads…",
	emptyTitle: "You have no ads yet.",
	emptyBody: "Create one and it will appear here.",
	retry: "Try again",
	signIn: "Sign in",
	columnAd: "Ad",
	columnSize: "Size",
	columnStatus: "Status",
	columnCreated: "Created",
	columnActions: "Actions",
	none: "—",
	previewHtml: "HTML",
	previewNone: "No preview",
	active: "Active",
	paused: "Paused",
	pause: "Pause",
	resume: "Resume",
	pausing: "Pausing…",
	resuming: "Resuming…",
	deleteAd: "Delete ad",
	deleted: "Ad deleted.",
	pausedNotice: "Ad paused.",
	resumedNotice: "Ad resumed.",
} as const;

export const DELETE_DIALOG_TEXT = {
	title: (name: string) => `Delete “${name}”?`,
	body: "The ad stops showing and cannot be restored. Its place under the limit is freed.",
	cancel: "Cancel",
	confirm: "Delete",
	deleting: "Deleting…",
} as const;

export const MY_ADS_ERROR_TEXT = {
	session: "Your session has expired.",
	sessionHint: "Sign in to see your ads.",
	busy: BUSY_TEXT,
	loadFailed: "Couldn’t load your ads.",
	loadFailedHint: "Check your connection and try again.",
	updateFailed: "Couldn’t update the ad. Try again.",
	deleteFailed: "Couldn’t delete the ad. Try again.",
	gone: "This ad no longer exists.",
} as const;
