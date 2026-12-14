import { API_BASE } from "@/lib/apiBase";
import { apiFetch } from "@/lib/http";
import {
	HTTP_NOT_FOUND,
	HTTP_TOO_MANY,
	HTTP_UNAUTHORIZED,
	RequestError,
} from "@/lib/requestError";
import { reportError } from "@/reporting/errors";
import { MY_ADS_ERROR_TEXT } from "./myAdsText";
import type { MyAd } from "./types";

/** The signed-in account's own line items; the BE answers 404 for anyone else's id. */
export const MY_ADS_URL = `${API_BASE}/adserver/line-items`;

/** Status of an answer that arrived but was not the shape this page reads. */
export const BAD_SHAPE = 0;

/** A failed «My ads» request; the UI maps the status to its own text, never the server's. */
export class MyAdsRequestError extends RequestError {
	constructor(status: number) {
		super(status, "My ads");
		this.name = "MyAdsRequestError";
	}
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Keeps only the fields the page reads, each checked; `null` when one is missing or wrong. */
function toMyAd(v: unknown): MyAd | null {
	if (!isRecord(v)) return null;
	const { id, name, sizes, active, createdAt } = v;
	if (
		typeof id !== "string" ||
		typeof name !== "string" ||
		typeof active !== "boolean" ||
		typeof createdAt !== "string" ||
		!Array.isArray(sizes) ||
		!sizes.every((s): s is string => typeof s === "string")
	) {
		return null;
	}
	return { id, name, sizes, active, createdAt };
}

function adUrl(id: string): string {
	return `${MY_ADS_URL}/${encodeURIComponent(id)}`;
}

/** Newest first, exactly as the server sends them; the page never re-sorts. */
export async function fetchMyAds(): Promise<MyAd[]> {
	const res = await apiFetch(MY_ADS_URL);
	if (!res.ok) throw new MyAdsRequestError(res.status);
	const data: unknown = await res.json().catch(() => null);
	if (!isRecord(data) || !Array.isArray(data.items)) {
		// Reported once (it is not retried); the body stays out of the report
		reportError(new Error("My ads: answer with an unexpected shape"), {
			where: "fetchMyAds",
		});
		throw new MyAdsRequestError(BAD_SHAPE);
	}
	const ads: MyAd[] = [];
	for (const item of data.items) {
		const ad = toMyAd(item);
		if (ad) ads.push(ad);
	}
	const skipped = data.items.length - ads.length;
	// Only the count: ad names are user input and stay out of error reports
	if (skipped > 0) {
		reportError(new Error("My ads: items with an unexpected shape skipped"), {
			where: "fetchMyAds",
			skipped,
		});
	}
	return ads;
}

/**
 * Pauses (`false`) or resumes (`true`) one ad and returns it as the server now has it.
 * `null`: the change was made but the answer could not be read, so the list should be reloaded.
 */
export async function setAdActive(
	id: string,
	active: boolean,
): Promise<MyAd | null> {
	const res = await apiFetch(adUrl(id), {
		method: "PATCH",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ active }),
	});
	if (!res.ok) throw new MyAdsRequestError(res.status);
	return toMyAd(await res.json().catch(() => null));
}

/** 404 counts as done: the ad is already gone (deleted in another tab), which is what was asked. */
export async function deleteAd(id: string): Promise<void> {
	const res = await apiFetch(adUrl(id), { method: "DELETE" });
	if (res.ok || res.status === HTTP_NOT_FOUND) return;
	throw new MyAdsRequestError(res.status);
}

function statusOf(error: unknown): number {
	return error instanceof MyAdsRequestError ? error.status : BAD_SHAPE;
}

/** Only a parsed answer of the wrong shape; a network error is not one. */
export function isBadShape(error: unknown): boolean {
	return error instanceof MyAdsRequestError && error.status === BAD_SHAPE;
}

/** Rate limit: «wait», not «check your connection». */
export function isRateLimited(error: unknown): boolean {
	return statusOf(error) === HTTP_TOO_MANY;
}

export function isSessionExpired(error: unknown): boolean {
	return statusOf(error) === HTTP_UNAUTHORIZED;
}

export function isAdGone(error: unknown): boolean {
	return statusOf(error) === HTTP_NOT_FOUND;
}

type Action = "load" | "update" | "delete";

const FAILED_TEXT: Record<Action, string> = {
	load: MY_ADS_ERROR_TEXT.loadFailed,
	update: MY_ADS_ERROR_TEXT.updateFailed,
	delete: MY_ADS_ERROR_TEXT.deleteFailed,
};

/** The text for a failed request; the server's own text is never shown. */
export function myAdsErrorMessage(error: unknown, action: Action): string {
	const status = statusOf(error);
	if (status === HTTP_UNAUTHORIZED) return MY_ADS_ERROR_TEXT.session;
	if (status === HTTP_TOO_MANY) return MY_ADS_ERROR_TEXT.busy;
	if (status === HTTP_NOT_FOUND && action === "update") {
		return MY_ADS_ERROR_TEXT.gone;
	}
	return FAILED_TEXT[action];
}
