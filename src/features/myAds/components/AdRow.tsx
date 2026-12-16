import { Button } from "@/components/ui/Button";
import { sizeLabel } from "@/features/advertise/adFormats";
import { cn } from "@/lib/cn";
import { formatAbsoluteDate } from "@/lib/format";
import { MY_ADS_TEXT } from "../myAdsText";
import type { MyAd } from "../types";
import { CreativeThumb } from "./CreativeThumb";
import { WAITING_CLASSES } from "./waiting";

type Props = {
	ad: MyAd;
	/** Its Pause / Resume request is on its way. */
	toggling: boolean;
	/** Its Delete request is on its way. */
	deleting: boolean;
	onToggle: (ad: MyAd) => void;
	onAskDelete: (ad: MyAd) => void;
};

/** A squeezed actions column moves a whole button to the next line; its label never breaks. */
const ROW_BUTTON_CLASSES = "shrink-0 whitespace-nowrap";

/**
 * The column name, read out on phones only. There the row is a card (its display changes),
 * and some screen readers then drop the table semantics and the column headers with them.
 * From `md` the real column header names the cell, so this is gone (`display: none`).
 */
function CardLabel({ text }: { text: string }) {
	return <span className="sr-only md:hidden">{`${text}: `}</span>;
}

/** One ad: a table row from `md`, a card on phones (same element, so one set of buttons). */
export function AdRow({
	ad,
	toggling,
	deleting,
	onToggle,
	onAskDelete,
}: Props) {
	const sizes = ad.sizes.length
		? ad.sizes.map(sizeLabel).join(", ")
		: MY_ADS_TEXT.none;
	const toggleText = toggling
		? ad.active
			? MY_ADS_TEXT.pausing
			: MY_ADS_TEXT.resuming
		: ad.active
			? MY_ADS_TEXT.pause
			: MY_ADS_TEXT.resume;

	return (
		<tr className="border-border max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-1 max-md:rounded-card max-md:border max-md:bg-surface max-md:p-4 md:border-t">
			<td className="max-md:col-start-1 max-md:row-start-1 md:max-w-56 md:px-4 md:py-3 lg:max-w-xs">
				{/* A flex box inside the cell: `display: flex` on the td would drop its table role */}
				<div className="flex min-w-0 items-center gap-3">
					<CreativeThumb preview={ad.preview} />
					<span
						className="block min-w-0 break-words font-medium text-fg md:truncate"
						title={ad.name}
					>
						{ad.name}
					</span>
				</div>
			</td>
			<td className="text-muted max-md:col-span-2 max-md:row-start-2 md:px-4 md:py-3">
				<CardLabel text={MY_ADS_TEXT.columnSize} />
				{sizes}
			</td>
			<td className="max-md:col-start-2 max-md:row-start-1 md:px-4 md:py-3">
				<CardLabel text={MY_ADS_TEXT.columnStatus} />
				<span
					className={cn(
						"inline-flex rounded-control px-2 py-0.5 text-xs font-semibold",
						ad.active
							? "bg-accent-soft text-accent-ink"
							: "bg-surface-2 text-muted",
					)}
				>
					{ad.active ? MY_ADS_TEXT.active : MY_ADS_TEXT.paused}
				</span>
			</td>
			<td className="text-muted max-md:col-span-2 max-md:row-start-3 md:px-4 md:py-3 md:whitespace-nowrap">
				<CardLabel text={MY_ADS_TEXT.columnCreated} />
				<time dateTime={ad.createdAt}>
					{formatAbsoluteDate(ad.createdAt) ?? MY_ADS_TEXT.none}
				</time>
			</td>
			<td className="max-md:col-span-2 max-md:row-start-4 max-md:pt-2 md:px-4 md:py-3">
				<div className="flex flex-wrap gap-2 md:justify-end">
					<Button
						size="sm"
						aria-disabled={toggling || undefined}
						className={cn(ROW_BUTTON_CLASSES, WAITING_CLASSES)}
						onClick={() => {
							if (!toggling) onToggle(ad);
						}}
					>
						{toggleText} <span className="sr-only">{ad.name}</span>
					</Button>
					<Button
						size="sm"
						variant="dangerQuiet"
						aria-disabled={deleting || undefined}
						className={cn(ROW_BUTTON_CLASSES, WAITING_CLASSES)}
						onClick={() => {
							if (!deleting) onAskDelete(ad);
						}}
					>
						{MY_ADS_TEXT.deleteAd} <span className="sr-only">{ad.name}</span>
					</Button>
				</div>
			</td>
		</tr>
	);
}
