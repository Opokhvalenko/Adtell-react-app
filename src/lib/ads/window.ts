import { reportError } from "@/reporting/errors";
export type AdSlotType = "inline" | "banner" | "sidebar";
export type SizeTuple = readonly [number, number];
export type SizeStr = `${number}x${number}`;

export interface AdsModule {
	uid?: string;

	initAds?: () => void | Promise<void>;
	requestAndDisplay?: (adUnits?: unknown) => void | Promise<void>;
	refreshAds?: (codes?: string[]) => void | Promise<void>;
	mount?: (
		id: string,
		sizes: Array<SizeTuple | SizeStr>,
		type: AdSlotType,
		el: HTMLElement,
	) => void | Promise<void>;
	unmount?: (id: string) => void | Promise<void>;
}

declare global {
	interface Window {
		__ads?: AdsModule;
	}
}

export function getAdsModule(): AdsModule | undefined {
	if (typeof window === "undefined") return undefined;
	return window.__ads;
}

export async function ensureAdsModule(): Promise<AdsModule | undefined> {
	if (typeof window === "undefined") return undefined;
	if (window.__ads) return window.__ads;

	try {
		const mod = await import("virtual:ads-module");
		await mod.initAds?.();
	} catch (e: unknown) {
		// The page goes on without ads (empty slots), but a broken ad module must be seen
		reportError(e, { where: "ads:load" });
	}

	if (!window.__ads) {
		window.__ads = {};
	}
	return window.__ads;
}
