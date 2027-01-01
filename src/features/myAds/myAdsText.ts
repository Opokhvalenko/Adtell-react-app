import { NAV_TEXT } from "@/components/nav/navText";
import { WHO_SEES_ADS } from "@/features/advertise/text";
import { BUSY_TEXT } from "@/lib/requestError";

export const MY_ADS_TEXT = {
	title: NAV_TEXT.myAds,
	subtitle: "Pause, resume or delete the ads you created.",
	limitHint:
		"Only deleting an ad frees a place under your ad limit. A paused ad still counts.",
	limitUsed: (used: number, limit: number) => `${used} of ${limit} ads used.`,
	limitRule: "Only deleting an ad frees a place; a paused ad still counts.",
	statesHint: `Active ads take part in auctions. Paused ads are never shown. ${WHO_SEES_ADS}`,
	loading: "Loading your ads…",
	emptyTitle: "You have no ads yet.",
	emptyBody: "Create one and it will appear here.",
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
	/** Shown in place of the list; the title above it is `loadTitle`. */
	loadSession: "Your session has expired. Sign in to see your ads.",
	busy: BUSY_TEXT,
	loadFailed: "Couldn’t load your ads.",
	loadTitle: "Couldn’t load your ads",
	unavailable: "Your ads are temporarily unavailable.",
	updateFailed: "Couldn’t update the ad. Try again.",
	deleteFailed: "Couldn’t delete the ad. Try again.",
	gone: "This ad no longer exists.",
} as const;
