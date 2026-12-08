import { Play, RefreshCw } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import AuctionStats from "./AuctionStats";

// Module constants: the slot effect re-mounts when `sizes` changes identity
const TOP_SIZES: SizeStr[] = ["728x90"];
const SIDE_SIZES: SizeStr[] = ["300x600", "300x250"];

function PrebidSlot({
	id,
	sizes,
	label,
}: {
	id: string;
	sizes: SizeStr[];
	label: string;
}) {
	const ref = useRef<HTMLDivElement>(null);

	useEffect(() => {
		let alive = true;
		(async () => {
			await import("virtual:ads-bridge");
			if (!alive) return;
			if (ref.current) {
				window.__ads?.mount?.(id, sizes, "inline", ref.current);
			}
		})();

		return () => {
			alive = false;
			import("virtual:ads-module").then((m) => m.unmount?.(id)).catch(() => {});
		};
	}, [id, sizes]);

	return (
		<div className="card max-w-full overflow-x-auto p-3">
			<div ref={ref} />
			<div className="mt-2 text-center text-xs text-muted">
				{label} — {sizes.join(", ")}
			</div>
		</div>
	);
}

export default function AdDemo() {
	const [ready, setReady] = useState(false);
	const topId = useId();
	const sideId = useId();

	useEffect(() => {
		(async () => {
			await import("virtual:ads-bridge");
			const ads = await import("virtual:ads-module");
			await ads.initAds?.();
			setReady(true);
		})();
	}, []);

	const start = () =>
		import("virtual:ads-module").then((m) => m.requestAndDisplay?.());

	const refresh = () =>
		import("virtual:ads-module").then((m) => m.refreshAds?.());

	return (
		<div className="space-y-8">
			<header className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
				<div>
					<h1 className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
						Ad Demo
					</h1>
					<p className="mt-1 text-sm text-muted">
						Interactive advertising auction demonstration
					</p>
				</div>
				<div className="flex gap-2">
					<Button variant="primary" disabled={!ready} onClick={start}>
						<Play aria-hidden="true" className="size-4" />
						{ready ? "Start auction" : "Initializing…"}
					</Button>
					<Button disabled={!ready} onClick={refresh}>
						<RefreshCw aria-hidden="true" className="size-4" />
						Refresh
					</Button>
				</div>
			</header>

			<AuctionStats />

			<section className="space-y-4">
				<h2 className="text-lg font-semibold text-fg">Advertisement Slots</h2>

				<div className="grid grid-cols-1 md:grid-cols-2 gap-6">
					<div className="space-y-3">
						<h3 className="text-sm font-medium text-fg">Top Banner (728×90)</h3>
						<PrebidSlot id={topId} sizes={TOP_SIZES} label="Top Banner" />
					</div>

					<div className="space-y-3">
						<h3 className="text-sm font-medium text-fg">
							Side Banner (300×600, 300×250)
						</h3>
						<PrebidSlot id={sideId} sizes={SIDE_SIZES} label="Side Banner" />
					</div>
				</div>
			</section>
		</div>
	);
}
