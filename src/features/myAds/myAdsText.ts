import { NAV_TEXT } from "@/components/nav/navText";
import { BUSY_TEXT } from "@/lib/requestError";

export const MY_ADS_TEXT = {
	title: NAV_TEXT.myAds,
	subtitle: "Pause, resume or delete the ads you created.",
	limitHint:
		"Only deleting an ad frees a place under your ad limit. A paused ad still counts.",
	limitUsed: (used: number, limit: number) => `${used} of ${limit} ads used.`,
	limitRule: "Only deleting an ad frees a place; a paused ad still counts.",
	statesHint:
		"Active ads take part in auctions. Paused ads are never shown. The site owner's ads are shown to everyone. Any other ad is shown only in the account that created it, while signed in.",
	loading: "Loading your ads…",
	emptyTitle: "You have no ads yet.",
	emptyBody: "Create one and it will appear here.",
	retry: "Try again",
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
	statistics: "Statistics",
	deleteAd: "Delete ad",
	deleted: "Ad deleted.",
	pausedNotice: "Ad paused.",
	resumedNotice: "Ad resumed.",
} as const;

/** The line under an ad's name. */
export const AD_TERMS_TEXT = {
	price: (amount: string) => `${amount} USD CPM`,
	noPrice: "No price set",
	allCountries: "All countries",
	countries: (codes: readonly string[]) => `Shown in ${codes.join(", ")}`,
	cap: (perDay: number) => `${perDay} a day per visitor`,
	noCap: "No daily cap",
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
