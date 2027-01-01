import { Megaphone, RefreshCw } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
	GOOGLE_AD_FRAME_WAIT_MS,
	GOOGLE_AD_ORIGIN,
	GOOGLE_AD_REFRESH,
	GOOGLE_AD_SANDBOX,
	GOOGLE_AD_SIZE,
	GOOGLE_AD_SRC,
	type GoogleAdState,
	googleAdStateOf,
} from "./googleAd";

export const GOOGLE_TEST_AD_TEXT = {
	title: "Google test ad",
	load: "Load a Google test ad",
	note: "Nothing goes to Google until you click. Then your browser asks Google for one non-personalised ad from its public sample unit, in a frame on our second address, adtell-ads.vercel.app. Google may then set its own cookies (see Privacy).",
	refresh: "Refresh the Google ad",
	frameTitle: "Google test ad",
	states: {
		loading: "Loading the Google ad…",
		shown: "Google showed an ad.",
		empty: "No ad: Google had none to show this time.",
		blocked:
			"Blocked: the Google ad did not load, maybe because of an ad blocker.",
	} satisfies Record<GoogleAdState, string>,
} as const;

/** A fixed box, so the click that adds the frame moves nothing below it. */
const BOX_STYLE = {
	width: `${GOOGLE_AD_SIZE.width}px`,
	height: `${GOOGLE_AD_SIZE.height}px`,
} as const;

/**
 * Google's tag on Ad Demo, apart from the Prebid auction. It runs in `public/google-ad.html` on
 * the ads origin, framed only after the click, and reports its state by message.
 */
export default function GoogleTestAd() {
	const titleId = useId();
	const frameRef = useRef<HTMLIFrameElement>(null);
	const [state, setState] = useState<GoogleAdState | null>(null);
	const loaded = state !== null;

	useEffect(() => {
		if (!loaded) return;
		const onMessage = (event: MessageEvent) => {
			// Only our own frame on the ads origin: any other window could post the same text
			const own = frameRef.current?.contentWindow;
			if (event.origin !== GOOGLE_AD_ORIGIN || !own || event.source !== own)
				return;
			const next = googleAdStateOf(event.data);
			if (next) setState(next);
		};
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, [loaded]);

	// The load button is gone after the click: keyboard focus goes to what replaced it
	useEffect(() => {
		if (loaded) frameRef.current?.focus({ preventScroll: true });
	}, [loaded]);

	// Each «loading» (the click, a refresh) gets its own wait; any answer from the frame ends it
	useEffect(() => {
		if (state !== "loading") return;
		const timer = window.setTimeout(
			() => setState("blocked"),
			GOOGLE_AD_FRAME_WAIT_MS,
		);
		return () => window.clearTimeout(timer);
	}, [state]);

	const refresh = () => {
		// The page is still waiting for Google: a second ask would restart only its own wait
		if (state === "loading") return;
		frameRef.current?.contentWindow?.postMessage(
			GOOGLE_AD_REFRESH,
			GOOGLE_AD_ORIGIN,
		);
		setState("loading");
	};

	return (
		<section aria-labelledby={titleId} className="space-y-4">
			<div className="space-y-1">
				<h2 id={titleId} className="text-xl font-semibold text-fg">
					{GOOGLE_TEST_AD_TEXT.title}
				</h2>
				<p className="max-w-2xl text-sm text-muted">
					{GOOGLE_TEST_AD_TEXT.note}
				</p>
			</div>
			<div className="flex flex-col items-center gap-3">
				<div
					data-testid="google-test-ad-box"
					style={BOX_STYLE}
					className="flex items-center justify-center rounded-md border border-dashed border-border"
				>
					{loaded ? (
						<iframe
							ref={frameRef}
							src={GOOGLE_AD_SRC}
							sandbox={GOOGLE_AD_SANDBOX}
							title={GOOGLE_TEST_AD_TEXT.frameTitle}
							width={GOOGLE_AD_SIZE.width}
							height={GOOGLE_AD_SIZE.height}
							className="block border-0"
						/>
					) : (
						<Button onClick={() => setState("loading")}>
							<Megaphone aria-hidden="true" className="size-4" />
							{GOOGLE_TEST_AD_TEXT.load}
						</Button>
					)}
				</div>
				{loaded && (
					<>
						<p role="status" className="text-sm text-muted">
							{GOOGLE_TEST_AD_TEXT.states[state]}
						</p>
						<Button onClick={refresh}>
							<RefreshCw aria-hidden="true" className="size-4" />
							{GOOGLE_TEST_AD_TEXT.refresh}
						</Button>
					</>
				)}
			</div>
		</section>
	);
}
