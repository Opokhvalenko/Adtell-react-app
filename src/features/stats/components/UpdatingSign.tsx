import { LoaderCircle } from "lucide-react";

export const UPDATING_TEXT = "Updating…";

/** Says that the rows on screen are about to be replaced; shown beside what was pressed. */
export function UpdatingSign() {
	return (
		<span className="flex items-center gap-1.5 text-sm text-muted">
			<LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
			{UPDATING_TEXT}
		</span>
	);
}
