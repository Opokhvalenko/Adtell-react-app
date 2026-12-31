import { Maximize2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ARTICLE_TEXT } from "./articleText";

type ArticlePictureProps = {
	/** Already checked: https only (`renderSafeHtml.tsx`). */
	src: string;
	alt: string;
	/** Inside a link of the story: the picture stays that link, a link in a link is not allowed. */
	inLink: boolean;
};

/**
 * A picture of a story. One shown smaller than it is opens at its full size in a new tab and has
 * a mark in its corner; the real size is known only once it has loaded, and the room for it
 * changes with the screen. The <a> is always there, without an address until then: put around
 * the picture later, it would load the picture again.
 */
export function ArticlePicture({ src, alt, inLink }: ArticlePictureProps) {
	const ref = useRef<HTMLImageElement>(null);
	const [shrunk, setShrunk] = useState(false);

	const measure = useCallback(() => {
		const picture = ref.current;
		if (picture) setShrunk(picture.naturalWidth > picture.clientWidth);
	}, []);
	// The observer also reports once at the start
	useEffect(() => {
		const picture = ref.current;
		if (!picture) return;
		const observer = new ResizeObserver(measure);
		observer.observe(picture);
		return () => observer.disconnect();
	}, [measure]);

	const picture = (
		<img
			ref={ref}
			src={src}
			alt={alt}
			loading="lazy"
			decoding="async"
			// The image host learns nothing about the reader's page
			referrerPolicy="no-referrer"
			style={{ maxWidth: "100%", height: "auto", borderRadius: "8px" }}
			// The observer is silent when the loaded picture is as big as its empty box was
			onLoad={measure}
		/>
	);
	if (inLink) return picture;

	return (
		<a
			href={shrunk ? src : undefined}
			target="_blank"
			rel="noopener noreferrer"
			// The margins are the link's (index.css). It must not look like a link of the text: the
			// picture's own text is shown while it loads and when it is broken
			className="story-picture relative block [font-weight:inherit]! text-inherit! no-underline!"
		>
			{picture}
			{shrunk && (
				<>
					{/* The space keeps the two parts of the link's name apart */}{" "}
					<span className="sr-only">{ARTICLE_TEXT.fullPicture}</span>
					<span
						aria-hidden="true"
						className="absolute right-2 bottom-2 flex size-7 items-center justify-center rounded-control border border-border bg-surface/90 text-fg"
					>
						<Maximize2 className="size-4" />
					</span>
				</>
			)}
		</a>
	);
}
