import { useState } from "react";
import { MY_ADS_TEXT } from "../myAdsText";
import type { MyAd } from "../types";
import { HtmlAdThumb } from "./HtmlAdThumb";
import { ThumbPlaceholder } from "./ThumbPlaceholder";

/**
 * Fixed size before anything loads, so a slow image never moves the row. A bit wider than
 * tall: a 728x90 banner still reads as a picture, not a thin strip.
 */
const BOX =
	"relative flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-control border border-border bg-surface-2";

/** Its own state, reset by `key={url}`: a new url gets a fresh try after a broken one. */
function ThumbImage({ url }: { url: string }) {
	const [broken, setBroken] = useState(false);
	if (broken) return <ThumbPlaceholder text={MY_ADS_TEXT.previewNone} />;
	return (
		<img
			src={url}
			alt=""
			loading="lazy"
			decoding="async"
			className="size-full object-contain"
			onError={() => setBroken(true)}
		/>
	);
}

/**
 * A small look at the ad. Only an image on this site's creative route is shown (checked in
 * `api.ts`); an HTML ad's markup runs only inside the sandboxed ad frame.
 */
export function CreativeThumb({
	ad: { id, preview },
}: {
	ad: Pick<MyAd, "id" | "preview">;
}) {
	return (
		<div className={BOX}>
			{preview.kind === "image" && (
				<ThumbImage key={preview.url} url={preview.url} />
			)}
			{preview.kind === "html" && <HtmlAdThumb adId={id} />}
			{preview.kind === "none" && (
				<ThumbPlaceholder text={MY_ADS_TEXT.previewNone} />
			)}
		</div>
	);
}
