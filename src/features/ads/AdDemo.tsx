import { Info, Play, RefreshCw, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { reportError } from "@/reporting/errors";
import AuctionStats from "./AuctionStats";
import DemoSlots from "./DemoSlots";
import GoogleTestAd from "./GoogleTestAd";

export const AD_DEMO_TEXT = {
	title: "Ad Demo",
	description:
		"Run a live Prebid auction with Adtelligent and Bidmatic test accounts and our own ad server, and watch the bids arrive.",
	/** Opening the page already ran the first auction, so the button repeats it. */
	runAgain: "Run again",
	initializing: "Initializing…",
	reload: "Reload page",
	refresh: "Refresh",
	loadFailed: "The ad module did not load. Reload the page to try again.",
	runFailed: "The auction did not finish. Try again.",
	slotsNote:
		"The auction fills the preview slots below: a banner and a 300×250 box.",
} as const;

type ModuleState = "loading" | "ready" | "failed";

/**
 * Loads the ad module, which runs the page's first auction on its own (`initAds`).
 * This page does not retry: after "failed" it offers a page reload.
 */
function useAdsModule(): ModuleState {
	const [state, setState] = useState<ModuleState>("loading");
	useEffect(() => {
		let alive = true;
		(async () => {
			await import("virtual:ads-bridge");
			const ads = await import("virtual:ads-module");
			await ads.initAds?.();
			if (alive) setState("ready");
		})().catch((e: unknown) => {
			reportError(e, { where: "AdDemo:load" });
			if (alive) setState("failed");
		});
		return () => {
			alive = false;
		};
	}, []);
	return state;
}

export default function AdDemo() {
	useDocumentTitle(pageTitle(AD_DEMO_TEXT.title));
	const moduleState = useAdsModule();
	const ready = moduleState === "ready";
	const [runError, setRunError] = useState<string | null>(null);
	/**
	 * One auction at a time: a double click must not start two. The buttons get `aria-disabled`
	 * meanwhile, not `disabled`: a disabled button drops the keyboard focus.
	 */
	const [busy, setBusy] = useState(false);
	const error = moduleState === "failed" ? AD_DEMO_TEXT.loadFailed : runError;

	const run = async (action: "requestAndDisplay" | "refreshAds") => {
		if (busy) return;
		setBusy(true);
		setRunError(null);
		try {
			const ads = await import("virtual:ads-module");
			await ads[action]?.();
		} catch (e: unknown) {
			// Shown in the page instead of an unhandled rejection, and reported like a failed load
			reportError(e, { where: "AdDemo:run" });
			setRunError(AD_DEMO_TEXT.runFailed);
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="space-y-8">
			<PageHeader
				title={AD_DEMO_TEXT.title}
				description={AD_DEMO_TEXT.description}
				actions={
					<>
						{moduleState === "failed" ? (
							<Button
								variant="primary"
								onClick={() => window.location.reload()}
							>
								<RotateCw aria-hidden="true" className="size-4" />
								{AD_DEMO_TEXT.reload}
							</Button>
						) : (
							<Button
								variant="primary"
								disabled={!ready}
								aria-disabled={busy || undefined}
								onClick={() => run("requestAndDisplay")}
							>
								<Play aria-hidden="true" className="size-4" />
								{ready ? AD_DEMO_TEXT.runAgain : AD_DEMO_TEXT.initializing}
							</Button>
						)}
						<Button
							disabled={!ready}
							aria-disabled={busy || undefined}
							onClick={() => run("refreshAds")}
						>
							<RefreshCw aria-hidden="true" className="size-4" />
							{AD_DEMO_TEXT.refresh}
						</Button>
					</>
				}
			/>

			{error && (
				<p role="alert" className="text-sm text-danger">
					{error}
				</p>
			)}

			<p className="flex items-start gap-2 text-sm text-muted">
				<Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
				{AD_DEMO_TEXT.slotsNote}
			</p>

			<DemoSlots />

			<AuctionStats />

			<GoogleTestAd />
		</div>
	);
}
