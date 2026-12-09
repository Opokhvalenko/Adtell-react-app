import { useId } from "react";
import { AD_FORMATS, type AdFormat, sizeLabel, sizeParts } from "./adFormats";
import { ADVERTISE_TEXT, FORMAT_TEXT } from "./text";

/** Wider than this, the preview box takes the stage's width; narrower, its height. */
const WIDE_RATIO = 2;

/** An outline of the format's first size; a shape, not an ad and not to scale. */
function FormatPreview({ size }: { size: SizeStr }) {
	const parts = sizeParts(size);
	if (!parts) return null;
	const wide = parts.w / parts.h > WIDE_RATIO;
	return (
		<div
			aria-hidden="true"
			className="flex h-28 items-center justify-center rounded-control bg-surface-2 p-3"
		>
			<div
				className={[
					"flex items-center justify-center rounded-control border border-dashed border-accent bg-accent-soft font-mono text-xs text-accent-ink",
					wide ? "w-11/12" : "h-full",
				].join(" ")}
				style={{ aspectRatio: `${parts.w} / ${parts.h}` }}
			>
				{sizeLabel(size)}
			</div>
		</div>
	);
}

function FormatCard({ format }: { format: AdFormat }) {
	const [first] = format.sizes;
	const text = FORMAT_TEXT[format.id];
	return (
		<li className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4">
			{first && <FormatPreview size={first} />}
			<h3 className="font-semibold text-fg">{text.name}</h3>
			<ul className="flex flex-wrap gap-2">
				{format.sizes.map((size) => (
					<li
						key={size}
						className="whitespace-nowrap rounded-control border border-border px-2 py-0.5 font-mono text-xs text-muted"
					>
						{sizeLabel(size)}
					</li>
				))}
			</ul>
			<p className="text-sm text-muted">{text.where}</p>
		</li>
	);
}

/** The slot shapes for sale, from the same sizes the layouts reserve. */
export function FormatsBlock() {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId}>
			<h2 id={headingId} className="text-xl font-semibold text-fg">
				{ADVERTISE_TEXT.formatsTitle}
			</h2>
			<p className="mt-1 mb-4 text-sm text-muted">
				{ADVERTISE_TEXT.formatsSub}
			</p>
			<ul
				aria-label={ADVERTISE_TEXT.formatsList}
				className="grid gap-3 md:grid-cols-3"
			>
				{AD_FORMATS.map((format) => (
					<FormatCard key={format.id} format={format} />
				))}
			</ul>
		</section>
	);
}
