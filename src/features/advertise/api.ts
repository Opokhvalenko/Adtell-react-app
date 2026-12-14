import { ANALYTICS_SUMMARY } from "@/config/analytics";
import { apiFetch } from "@/lib/http";
import { HTTP_TOO_MANY, RequestError } from "@/lib/requestError";
import { AUDIENCE_ERROR_TEXT } from "./text";

/** Site-wide totals for the last `SUMMARY_WINDOW_DAYS` days (`GET /api/analytics/summary`, public). */
export type AudienceSummary = {
	/** First day of the window, `YYYY-MM-DD` (UTC) */
	from: string;
	/** Last day of the window, `YYYY-MM-DD` (UTC) */
	to: string;
	pageViews: number;
	auctions: number;
	bids: number;
	wins: number;
};

export const AUDIENCE_COUNTS = [
	"pageViews",
	"auctions",
	"bids",
	"wins",
] as const;
export type AudienceCount = (typeof AUDIENCE_COUNTS)[number];

/** A failed summary request; status 0 = the answer was not a summary. */
export class SummaryRequestError extends RequestError {
	constructor(status: number) {
		super(status, "Audience summary");
		this.name = "SummaryRequestError";
	}
}

const NOT_A_SUMMARY = 0;

const isCount = (v: unknown): v is number =>
	typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

function isAudienceSummary(v: unknown): v is AudienceSummary {
	if (!v || typeof v !== "object") return false;
	const o = v as Record<string, unknown>;
	return (
		typeof o.from === "string" &&
		typeof o.to === "string" &&
		AUDIENCE_COUNTS.every((key) => isCount(o[key]))
	);
}

/**
 * The audience totals. A wrong shape is an error, never zeros: «New site» on a broken
 * backend would be fake data.
 */
export async function fetchAudienceSummary(): Promise<AudienceSummary> {
	const res = await apiFetch(ANALYTICS_SUMMARY);
	if (!res.ok) throw new SummaryRequestError(res.status);
	const data: unknown = await res.json();
	if (!isAudienceSummary(data)) throw new SummaryRequestError(NOT_A_SUMMARY);
	return data;
}

export function audienceErrorMessage(error: unknown): string {
	return error instanceof SummaryRequestError && error.status === HTTP_TOO_MANY
		? AUDIENCE_ERROR_TEXT.busy
		: AUDIENCE_ERROR_TEXT.unavailable;
}

/**
 * Nothing at all in the window: the site is new, not broken. Any non-zero count is shown,
 * even without page views (the event route counts each event on its own).
 */
export const isEmptySummary = (s: AudienceSummary): boolean =>
	AUDIENCE_COUNTS.every((key) => s[key] === 0);
