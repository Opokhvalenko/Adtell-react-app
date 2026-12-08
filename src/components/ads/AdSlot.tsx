import type { JSX } from "react";
import { type HTMLAttributes, useEffect, useId, useMemo, useRef } from "react";
import { ensureAdsModule, getAdsModule } from "@/lib/ads/window";
import { cn } from "@/lib/cn";
import { reportError } from "@/reporting/errors-lazy";

type Runtime = {
	uid?: string;
	endpoint?: string;
	registry?: Record<string, { sizes: SizeTuple[]; type: AdSlotType }>;
	requestAndDisplay?: (opts: RequestOpts) => Promise<void>;
	refreshAds?: (ids?: string[]) => Promise<void> | void;
	unmount?: (id: string) => void;
};

export type AdSlotProps = HTMLAttributes<HTMLDivElement> & {
	sizes?: SizeStr[];
	type?: AdSlotType;
	geo?: string;
	floorCpm?: number;
	endpoint?: string;
	fallbackMs?: number;
	placement?: "inline" | "banner" | "sidebar-right";
	disableBadge?: boolean;
};

type RequestOpts = {
	el: HTMLElement;
	size: SizeStr;
	type: AdSlotType;
	geo?: string;
	uid?: string;
	floor?: number;
	endpoint?: string;
	domId?: string;
};

function parseSize(s: SizeStr) {
	const [w, h] = s.split("x").map((n) => parseInt(n, 10));
	return { w: Number.isFinite(w) ? w : 300, h: Number.isFinite(h) ? h : 250 };
}

function toTuple(s: SizeStr): SizeTuple {
	const [w, h] = s.split("x").map(Number);
	return [w, h] as SizeTuple;
}

/** A module constant: `sizes` is an effect dependency, so a fresh default array would re-mount. */
const DEFAULT_SIZES: SizeStr[] = ["300x250"];

export const AD_SLOT_TEXT = {
	label: "Advertisement",
	loading: "Loading ad…",
	empty: "No ad for this slot",
} as const;

/**
 * Shown when no bidder fills the slot in time: an honest empty slot with its size,
 * built from DOM nodes (no HTML strings), so nothing in it can be read as markup.
 */
function renderFallbackAd(
	element: HTMLElement,
	size: { w: number; h: number },
) {
	const box = document.createElement("div");
	box.className =
		"flex h-full w-full flex-col items-center justify-center gap-0.5 text-xs text-muted";
	box.dataset.adFallback = "";
	const title = document.createElement("span");
	title.className = "font-medium";
	title.textContent = AD_SLOT_TEXT.empty;
	const meta = document.createElement("span");
	meta.textContent = `${size.w}×${size.h}`;
	box.append(title, meta);
	element.replaceChildren(box);
}

function safeUnmount(domId: string) {
	try {
		const m = getAdsModule() as unknown as Runtime | undefined;
		m?.unmount?.(domId);
	} catch {}
	document.getElementById(domId)?.replaceChildren();
}

export default function AdSlot({
	id,
	className,
	sizes = DEFAULT_SIZES,
	type = "inline",
	fallbackMs = 800,
	placement = "inline",
	disableBadge = false,
}: AdSlotProps): JSX.Element {
	const uid = useId();
	const domId = id || `adslot-${uid}`;
	const hostRef = useRef<HTMLDivElement>(null);

	const first = useMemo(() => parseSize(sizes[0] ?? "300x250"), [sizes]);

	const placementCls = useMemo(() => {
		switch (placement) {
			case "sidebar-right":
				return "hidden xl:flex xl:sticky xl:top-24 xl:self-start xl:justify-start xl:ml-4";
			case "banner":
				return "w-full justify-center";
			default:
				return "";
		}
	}, [placement]);

	useEffect(() => {
		if (typeof window === "undefined") return;
		if (!hostRef.current || sizes.length === 0) return;

		const el = hostRef.current;
		let visible = false;
		let fallbackTimer: number | undefined;

		const mountWhenVisible = async () => {
			if (visible) return;
			visible = true;

			try {
				const maybe = ensureAdsModule();
				if (maybe instanceof Promise) await maybe;

				const adsModule = getAdsModule() as unknown as Runtime | undefined;
				if (adsModule) {
					adsModule.registry ??= {};
					adsModule.registry[domId] = {
						sizes: sizes.map(toTuple),
						type,
					};
				}
			} catch (e) {
				reportError(e, { where: "AdSlot:mount", domId });
			}

			// Wait for prebid.auction.js (initAds) to fill the container, show fallback if empty
			fallbackTimer = window.setTimeout(() => {
				const hasIframe = !!el.querySelector("iframe");
				const hasImg = !!el.querySelector("img");
				const hasContent = el.children.length > 1;
				if (!hasIframe && !hasImg && !hasContent) {
					renderFallbackAd(el, first);
				}
			}, fallbackMs) as unknown as number;
		};

		const io = new IntersectionObserver(
			(entries) => {
				for (const en of entries) {
					if (en.isIntersecting) {
						io.disconnect();
						void mountWhenVisible();
						break;
					}
				}
			},
			{ rootMargin: "0px 0px 200px 0px", threshold: 0.01 },
		);

		io.observe(el);

		return () => {
			io.disconnect();
			if (fallbackTimer) window.clearTimeout(fallbackTimer);
			safeUnmount(domId);
		};
	}, [domId, sizes, type, fallbackMs, first]);

	return (
		<div
			className={cn(
				"relative inline-flex flex-col items-center max-w-full",
				placementCls,
				className,
			)}
		>
			<div
				id={domId}
				ref={hostRef}
				className={cn(
					"ad-slot max-w-full rounded-control border border-dashed border-border bg-surface-2",
					"flex items-center justify-center text-center relative overflow-hidden",
				)}
				style={{ width: first.w, height: first.h, minHeight: first.h }}
			>
				<span className="text-xs text-muted">
					{AD_SLOT_TEXT.loading} · {first.w}×{first.h}
				</span>
			</div>

			{!disableBadge && (
				<span className="mt-1 text-[11px] leading-none text-muted">
					{AD_SLOT_TEXT.label}
				</span>
			)}
		</div>
	);
}
