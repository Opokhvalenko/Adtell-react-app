import { Info, Play, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { reportError } from "@/reporting/errors";
import AuctionStats from "./AuctionStats";
import DemoSlots from "./DemoSlots";

export const AD_DEMO_TEXT = {
	title: "Ad Demo",
	description:
		"Run a live Prebid auction against test bidders and watch the bids arrive.",
	start: "Start auction",
	initializing: "Initializing…",
	refresh: "Refresh",
	loadFailed: "The ad module did not load. Reload the page to try again.",
	runFailed: "The auction did not finish. Try again.",
	slotsNote:
		"The auction fills the preview slots below: a banner and a 300×250 box.",
} as const;

export default function AdDemo() {
	const [ready, setReady] = useState(false);
	const [error, setError] = useState<string | null>(null);
	/** One auction at a time: a double click must not start two. */
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		let alive = true;
		(async () => {
			await import("virtual:ads-bridge");
			const ads = await import("virtual:ads-module");
			await ads.initAds?.();
			if (alive) setReady(true);
		})().catch((e: unknown) => {
			reportError(e, { where: "AdDemo:load" });
			if (alive) setError(AD_DEMO_TEXT.loadFailed);
		});
		return () => {
			alive = false;
		};
	}, []);

	const run = async (action: "requestAndDisplay" | "refreshAds") => {
		setBusy(true);
		setError(null);
		try {
			const ads = await import("virtual:ads-module");
			await ads[action]?.();
		} catch (e: unknown) {
			// Shown in the page instead of an unhandled rejection, and reported like a failed load
			reportError(e, { where: "AdDemo:run" });
			setError(AD_DEMO_TEXT.runFailed);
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
						<Button
							variant="primary"
							disabled={!ready || busy}
							onClick={() => run("requestAndDisplay")}
						>
							<Play aria-hidden="true" className="size-4" />
							{ready ? AD_DEMO_TEXT.start : AD_DEMO_TEXT.initializing}
						</Button>
						<Button disabled={!ready || busy} onClick={() => run("refreshAds")}>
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
		</div>
	);
}
