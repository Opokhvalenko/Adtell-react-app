import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/store/auth";
import {
	AD_DOC_HEAD,
	connectAdFrame,
	createAdFrame,
} from "../../../../modules/adFrame.js";
import { MY_ADS_TEXT } from "../myAdsText";
import type { HtmlAd } from "../types";
import { adPreviewQuery } from "../useMyAds";
import { ThumbPlaceholder } from "./ThumbPlaceholder";

/** Asked for a little before the row scrolls into view. */
const NEAR_SCREEN = "200px 0px";

/**
 * Draws the ad into `host`, scaled down to fit it, in the sandboxed frame every ad on the site
 * runs in. Looking is not showing: no win or impression is reported. Returns the clean-up.
 */
function drawAd(
	host: HTMLElement,
	{ html, w, h }: HtmlAd,
	onShown: (shown: boolean) => void,
): () => void {
	let left = false;
	const frame = createAdFrame({ ad: html }, w, h);
	const scale = Math.min(host.clientWidth / w, host.clientHeight / h, 1);
	Object.assign(frame.style, {
		position: "absolute",
		top: "50%",
		left: "50%",
		transform: `translate(-50%, -50%) scale(${scale})`,
	});
	host.replaceChildren(frame);
	connectAdFrame(frame, `${AD_DOC_HEAD}${html}`, {
		onRendered: () => {
			if (!left) onShown(true);
		},
		onTimeout: () => frame.remove(),
	});
	return () => {
		left = true;
		frame.remove();
		onShown(false);
	};
}

/**
 * The HTML ad itself, small. Until it is drawn, and when it cannot be, the box says «HTML».
 * `inert`: a click, Tab or a screen reader never gets into the ad.
 */
export function HtmlAdThumb({ adId }: { adId: string }) {
	const hostRef = useRef<HTMLDivElement>(null);
	const [near, setNear] = useState(false);
	const [shown, setShown] = useState(false);
	const userId = useAuth((s) => s.userId);
	const { data: ad } = useQuery({
		...adPreviewQuery(userId, adId),
		enabled: near && userId !== null,
	});

	useEffect(() => {
		const host = hostRef.current;
		if (!host) return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				observer.disconnect();
				setNear(true);
			},
			{ rootMargin: NEAR_SCREEN },
		);
		observer.observe(host);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		const host = hostRef.current;
		if (!host || !ad) return;
		return drawAd(host, ad, setShown);
	}, [ad]);

	return (
		<>
			{!shown && <ThumbPlaceholder text={MY_ADS_TEXT.previewHtml} />}
			{/* The frame goes here; React never renders into it */}
			<div ref={hostRef} inert className="absolute inset-0" />
		</>
	);
}
