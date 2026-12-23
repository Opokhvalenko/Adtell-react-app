import { LoaderCircle } from "lucide-react";

export const LOADER_TEXT = { label: "Loading…" } as const;

export default function Loader({
	label = LOADER_TEXT.label,
	className = "p-4",
}: {
	label?: string;
	className?: string;
}) {
	return (
		<div className={`flex flex-col items-center justify-center ${className}`}>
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
