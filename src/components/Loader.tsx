import { LoaderCircle } from "lucide-react";

export default function Loader({
	label = "Loading…",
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
