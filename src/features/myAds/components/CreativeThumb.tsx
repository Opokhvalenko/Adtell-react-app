import { useState } from "react";
import { MY_ADS_TEXT } from "../myAdsText";
import type { MyAdPreview } from "../types";

/**
 * Fixed size before anything loads, so a slow image never moves the row. A bit wider than
 * tall: a 728x90 banner still reads as a picture, not a thin strip.
 */
const BOX =
	"flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-control border border-border bg-surface-2";

/** Decorative like the image's empty `alt`: the ad's name next to it names the row. */
function Placeholder({ text }: { text: string }) {
	return (
		<span
			aria-hidden="true"
			className="px-1 text-center text-xs leading-tight text-muted"
		>
			{text}
		</span>
	);
}

/** Its own state, reset by `key={url}`: a new url gets a fresh try after a broken one. */
function ThumbImage({ url }: { url: string }) {
	const [broken, setBroken] = useState(false);
	if (broken) return <Placeholder text={MY_ADS_TEXT.previewNone} />;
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
 * `api.ts`); an HTML ad's markup never reaches the page, so it is named, not drawn.
 */
export function CreativeThumb({ preview }: { preview: MyAdPreview }) {
	return (
		<div className={BOX}>
			{preview.kind === "image" ? (
				<ThumbImage key={preview.url} url={preview.url} />
			) : (
				<Placeholder
					text={
						preview.kind === "html"
							? MY_ADS_TEXT.previewHtml
							: MY_ADS_TEXT.previewNone
					}
				/>
			)}
		</div>
	);
}
