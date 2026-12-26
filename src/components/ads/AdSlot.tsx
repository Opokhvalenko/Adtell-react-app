import type { JSX } from "react";
import { useEffect, useId, useMemo, useRef } from "react";
import { ensureAdsModule, getAdsModule } from "@/lib/ads/window";
import { cn } from "@/lib/cn";
import { reportError } from "@/reporting/errors";

export type AdSlotProps = {
	id?: string;
	className?: string;
	sizes?: SizeStr[];
	type?: AdSlotType;
	/** How long a slot the ad module never touched waits before it shows the empty bar */
	fallbackMs?: number;
	disableBadge?: boolean;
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
	empty: "No ad right now",
} as const;

/**
 * From the slot coming into view (the timer below starts then) until the module starts its auction
 * on a cold, slow (Slow 4G) load. Prebid is downloaded only when the module boots and shares the
 * network with the story's pictures, so this took up to 3.3 s with the real API; 1 s more is kept
 * so a slow phone does not show the empty bar and then an ad.
 */
const SLOW_BOOT_ALLOWANCE_MS = 4500;
/**
 * The module's auction timings, as literals so this file never loads the ad module (it is the ad
 * chunk); a test pins them to the module: the slower of the bidders (`BIDDER_TIMEOUT`, 500 ms)
 * and the own ad server (`REQUEST_TIMEOUT_MS`), then the late pass (`LATE_PASS_MS`). No GPT
 * delay: it applies only when there is a winner, and then no empty bar is drawn.
 */
const AUCTION_SLOWEST_SOURCE_MS = 2000;
const AUCTION_LATE_PASS_MS = 250;
/** When an auction without a winner ends and the module draws the empty bar itself. */
export const AUCTION_NO_WINNER_END_MS =
	AUCTION_SLOWEST_SOURCE_MS + AUCTION_LATE_PASS_MS;
/**
 * The empty bar for a slot the module never reached (chunk or Prebid failed or hung). Shorter
 * would draw the bar over an ad that is still on its way, which then replaces it (AFE-R76 flash).
 */
export const DEFAULT_FALLBACK_MS =
	SLOW_BOOT_ALLOWANCE_MS + AUCTION_NO_WINNER_END_MS;

/**
 * An empty inline slot shrinks to a slim bar instead of keeping a big grey box. The top banner
 * keeps its reserved size: it sits above the content, so shrinking it would move the page.
 */
export const EMPTY_SLOT_HEIGHT_PX = 36;

/**
 * Shown when no bidder fills the slot in time: an honest empty slot, built from DOM nodes
 * (no HTML strings), so nothing in it can be read as markup. The banner keeps the size the
 * slot's own style gives it; any other slot becomes the slim bar.
 */
function renderFallbackAd(element: HTMLElement, type: AdSlotType) {
	const box = document.createElement("div");
	box.className =
		"flex h-full w-full items-center justify-center text-xs text-muted";
	// The page it was drawn on: the ad module keeps such a bar for the rest of that page view
	box.dataset.adFallback = window.location.pathname;
	box.textContent = AD_SLOT_TEXT.empty;
	if (type !== "banner") {
		// The slim bar's height includes its frame
		element.style.boxSizing = "border-box";
		element.style.height = `${EMPTY_SLOT_HEIGHT_PX}px`;
		element.style.minHeight = `${EMPTY_SLOT_HEIGHT_PX}px`;
	}
	element.replaceChildren(box);
}

/** Frees the slot in the ad module; a failure is reported, and the element is cleared anyway. */
function safeUnmount(domId: string) {
	const report = (e: unknown) =>
		reportError(e, { where: "AdSlot:unmount", domId });
	try {
		Promise.resolve(getAdsModule()?.unmount?.(domId)).catch(report);
	} catch (e: unknown) {
		report(e);
	}
	document.getElementById(domId)?.replaceChildren();
}

export default function AdSlot({
	id,
	className,
	sizes = DEFAULT_SIZES,
	type = "inline",
	fallbackMs = DEFAULT_FALLBACK_MS,
	disableBadge = false,
}: AdSlotProps): JSX.Element {
	const uid = useId();
	const domId = id || `adslot-${uid}`;
	const hostRef = useRef<HTMLDivElement>(null);

	const first = useMemo(() => parseSize(sizes[0] ?? "300x250"), [sizes]);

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

				const adsModule = getAdsModule();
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

			// The module fills the slot or marks it empty itself; this covers a slot it never reached.
			// Anything besides its empty placeholder (iframe, creative, empty bar) counts as filled.
			fallbackTimer = window.setTimeout(() => {
				const filled = Array.from(el.children).some(
					(child) => !child.classList.contains("ads-placeholder"),
				);
				if (!filled) renderFallbackAd(el, type);
			}, fallbackMs);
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
	}, [domId, sizes, type, fallbackMs]);

	return (
		<div
			className={cn(
				"relative inline-flex max-w-full flex-col items-center gap-1.5",
				className,
			)}
		>
			{!disableBadge && (
				<span className="text-xs font-medium uppercase leading-none tracking-wider text-muted">
					{AD_SLOT_TEXT.label}
				</span>
			)}
			<div
				id={domId}
				ref={hostRef}
				className={cn(
					// content-box: the 1px frame sits outside the reserved size, as the module sizes it
					"ad-slot box-content max-w-full rounded-control border border-border bg-surface",
					"flex items-center justify-center text-center relative overflow-hidden",
					// Below ad-fit the phone banner spans the screen (index.css): a side frame
					// would push it 1 px past each edge, round corners would clip the creative
					type === "banner" && "max-ad-fit:rounded-none max-ad-fit:border-x-0",
				)}
				style={{ width: first.w, height: first.h, minHeight: first.h }}
			/>
		</div>
	);
}
