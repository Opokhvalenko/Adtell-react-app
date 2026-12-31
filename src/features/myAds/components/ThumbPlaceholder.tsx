/** Decorative like an image's empty `alt`: the ad's name next to it names the row. */
export function ThumbPlaceholder({ text }: { text: string }) {
	return (
		<span
			aria-hidden="true"
			className="px-1 text-center text-xs leading-tight text-muted"
		>
			{text}
		</span>
	);
}
