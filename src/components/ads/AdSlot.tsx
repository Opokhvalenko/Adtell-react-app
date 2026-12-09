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
	/** Who fills the slot in this demo; for screen readers only, readers see just "Advertisement" */
	label?: string;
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

/** Long enough for a normal auction (Prebid load + bidder timeout + late retry). */
const DEFAULT_FALLBACK_MS = 3000;

/** An empty slot shrinks to a slim bar instead of keeping a big grey box. */
export const EMPTY_SLOT_HEIGHT_PX = 36;

/**
 * Shown when no bidder fills the slot in time: an honest, slim empty slot,
 * built from DOM nodes (no HTML strings), so nothing in it can be read as markup.
 */
function renderFallbackAd(element: HTMLElement) {
	const box = document.createElement("div");
	box.className =
		"flex h-full w-full items-center justify-center text-xs text-muted";
	box.dataset.adFallback = "";
	box.textContent = AD_SLOT_TEXT.empty;
	// The bar's height includes its frame
	element.style.boxSizing = "border-box";
	element.style.height = `${EMPTY_SLOT_HEIGHT_PX}px`;
	element.style.minHeight = `${EMPTY_SLOT_HEIGHT_PX}px`;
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
	label,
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
				if (!filled) renderFallbackAd(el);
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
					{label && <span className="sr-only"> · {label}</span>}
				</span>
			)}
			<div
				id={domId}
				ref={hostRef}
				className={cn(
					// content-box: the 1px frame sits outside the reserved size, as the module sizes it
					"ad-slot box-content max-w-full rounded-control border border-border bg-surface",
					"flex items-center justify-center text-center relative overflow-hidden",
				)}
				style={{ width: first.w, height: first.h, minHeight: first.h }}
			/>
		</div>
	);
}
