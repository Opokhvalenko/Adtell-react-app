import { LoaderCircle } from "lucide-react";

export const LOADER_TEXT = { label: "Loading…" } as const;

/** For a page (or its session check) on its way: the shell keeps its end hidden (`page-shell`). */
export default function Loader({
	label = LOADER_TEXT.label,
	className = "p-4",
}: {
	label?: string;
	className?: string;
}) {
	return (
		<div
			data-page-loading
			className={`flex flex-col items-center justify-center ${className}`}
		>
			<LoaderCircle
				aria-hidden="true"
				className="mb-3 size-6 animate-spin text-muted"
			/>
			<output aria-live="polite" className="text-sm text-muted">
				{label}
			</output>
		</div>
	);
}
