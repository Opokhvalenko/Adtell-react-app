import { Copy, Download, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";

type ExportActionsProps = {
	/** Nothing to export yet (loading, error or no rows). */
	disabled?: boolean;
	/** The CSV file is being prepared: the button stays focusable and ignores presses. */
	exporting?: boolean;
	onExportCSV: () => void;
	onCopyCSV: () => void;
};

/** Page-level actions; they sit in the page header next to the title. */
export function ExportActions({
	disabled,
	exporting,
	onExportCSV,
	onCopyCSV,
}: ExportActionsProps) {
	return (
		<>
			<Button
				size="sm"
				// Rows going away mid-export (new range, failed refetch) must not drop its focus. If they
				// are still gone when it ends, the button is disabled then and focus may fall to the
				// page; the notice line announces the result. Accepted: rare, nothing is lost
				disabled={disabled && !exporting}
				// Busy keeps focus on the button (a disabled one would drop it); the press is ignored here
				aria-disabled={exporting || undefined}
				aria-busy={exporting || undefined}
				onClick={() => {
					if (!exporting) onExportCSV();
				}}
				title="Download CSV"
			>
				{exporting ? (
					<LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
				) : (
					<Download aria-hidden="true" className="size-4" />
				)}
				CSV
			</Button>
			<Button
				size="icon"
				disabled={disabled}
				onClick={onCopyCSV}
				title="Copy CSV to clipboard"
				aria-label="Copy CSV to clipboard"
			>
				<Copy aria-hidden="true" className="size-4" />
			</Button>
		</>
	);
}
