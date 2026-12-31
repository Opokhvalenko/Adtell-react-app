import { API_BASE } from "@/lib/apiBase";
import { apiFetch } from "@/lib/http";
import { isRecord } from "@/lib/isRecord";
import {
	HTTP_NOT_FOUND,
	HTTP_TOO_MANY,
	HTTP_UNAUTHORIZED,
	RequestError,
} from "@/lib/requestError";
import { reportError } from "@/reporting/errors";
import { MY_ADS_ERROR_TEXT } from "./myAdsText";
import type {
	AdTerms,
	HtmlAd,
	MyAd,
	MyAdPreview,
	MyAdsList,
	UpdatedAd,
} from "./types";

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

/**
 * A stored creative image on this site, exactly the BE's key shape (a v4 UUID, lower case).
 * The url stays relative: it is same-origin through the `/api` rewrite, so it is not given
 * `API_BASE` (which would also let a different host past this check).
 */
const CREATIVE_IMAGE_URL =
	/^\/api\/creative-images\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const NO_PREVIEW: MyAdPreview = Object.freeze({ kind: "none" });

/**
 * The preview the answer gives, or `undefined` when it has none that can be read. Only an
 * image on this site's creative route becomes an `<img>`; any other url is not trusted.
 */
function toPreview(v: unknown): MyAdPreview | undefined {
	if (!isRecord(v)) return undefined;
	if (v.kind === "image") {
		return typeof v.url === "string" && CREATIVE_IMAGE_URL.test(v.url)
			? { kind: "image", url: v.url }
			: undefined;
	}
	if (v.kind === "html") return { kind: "html" };
	if (v.kind === "none") return NO_PREVIEW;
	return undefined;
}

function isStringList(v: unknown): v is string[] {
	return Array.isArray(v) && v.every((s) => typeof s === "string");
}

/** A number from 0, or `null` for «not set»; `undefined` is a missing field. */
function isAmountOrNull(v: unknown): v is number | null {
	return v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0);
}

/**
 * All of the terms or none of them: a half-read line could say «All countries» about an ad that
 * has some. The bid takes the higher price, else the lower one, and a cap of 0 is no cap.
 */
function toTerms(v: Record<string, unknown>): AdTerms | undefined {
	const { minCpm, maxCpm, geo, frequencyPerDay } = v;
	if (
		!isAmountOrNull(minCpm) ||
		!isAmountOrNull(maxCpm) ||
		!isAmountOrNull(frequencyPerDay) ||
		!isStringList(geo)
	) {
		return undefined;
	}
	return { cpm: maxCpm ?? minCpm, geo, dailyCap: frequencyPerDay || null };
}

/**
 * Keeps only the fields the page reads, each checked; `null` when one is missing or wrong.
 * A missing or unreadable `preview` or `terms` never drops the ad: it is left out here.
 */
function toUpdatedAd(v: unknown): UpdatedAd | null {
	if (!isRecord(v)) return null;
	const { id, name, sizes, active, createdAt } = v;
	if (
		typeof id !== "string" ||
		typeof name !== "string" ||
		typeof active !== "boolean" ||
		typeof createdAt !== "string" ||
		!isStringList(sizes)
	) {
		return null;
	}
	const ad: UpdatedAd = { id, name, sizes, active, createdAt };
	const preview = toPreview(v.preview);
	if (preview) ad.preview = preview;
	const terms = toTerms(v);
	if (terms) ad.terms = terms;
	return ad;
}

/** A listed ad without a readable preview shows «No preview». */
function toMyAd(v: unknown): MyAd | null {
	const ad = toUpdatedAd(v);
	return ad && { ...ad, preview: ad.preview ?? NO_PREVIEW };
}

function toLimit(v: unknown): number | null {
	return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null;
}

function adUrl(id: string): string {
	return `${MY_ADS_URL}/${encodeURIComponent(id)}`;
}

/** The ads newest first, exactly as the server sends them; the page never re-sorts. */
export async function fetchMyAds(): Promise<MyAdsList> {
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
	// With a skipped ad the page cannot count the places in use, so it names no number
	return { ads, limit: skipped === 0 ? toLimit(data.limit) : null };
}

function isSide(v: unknown): v is number {
	return typeof v === "number" && Number.isInteger(v) && v > 0;
}

/** The markup of an own HTML ad. Untrusted: it may only go into the sandboxed ad frame. */
export async function fetchAdPreview(
	id: string,
	signal?: AbortSignal,
): Promise<HtmlAd> {
	const res = await apiFetch(`${adUrl(id)}/preview`, { signal });
	if (!res.ok) throw new MyAdsRequestError(res.status);
	const data: unknown = await res.json().catch(() => null);
	if (
		!isRecord(data) ||
		typeof data.html !== "string" ||
		data.html.trim() === "" ||
		!isSide(data.w) ||
		!isSide(data.h)
	) {
		throw new MyAdsRequestError(BAD_SHAPE);
	}
	return { html: data.html, w: data.w, h: data.h };
}

/**
 * Pauses (`false`) or resumes (`true`) one ad and returns it as the server now has it.
 * `null`: the change was made but the answer could not be read, so the list should be reloaded.
 * No `preview` in the result: the answer had none to read, so the list keeps the one it shows.
 */
export async function setAdActive(
	id: string,
	active: boolean,
): Promise<UpdatedAd | null> {
	const res = await apiFetch(adUrl(id), {
		method: "PATCH",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ active }),
	});
	if (!res.ok) throw new MyAdsRequestError(res.status);
	return toUpdatedAd(await res.json().catch(() => null));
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
