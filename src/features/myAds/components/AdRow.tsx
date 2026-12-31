import { Link } from "react-router-dom";
import { Button, buttonClasses } from "@/components/ui/Button";
import { sizeLabel } from "@/features/advertise/adFormats";
import { adStatsSearch } from "@/features/stats/utils/statsView";
import { cn } from "@/lib/cn";
import { formatAbsoluteDate } from "@/lib/format";
import { PATHS } from "@/routes/paths";
import { AD_TERMS_TEXT, MY_ADS_TEXT } from "../myAdsText";
import type { AdTerms, MyAd } from "../types";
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

/** Size and date on a card: under the name, not under the picture (64 px and a 12 px gap). */
const CARD_DETAIL_CLASSES = "text-muted max-lg:pl-19 max-md:col-span-2";

/** Four decimals, so a price like 0.005 does not read as 0.01. */
const PRICE = new Intl.NumberFormat("en-US", {
	minimumFractionDigits: 2,
	maximumFractionDigits: 4,
});

/**
 * One part of the line, with a dot before it. The parts start 12 px left of the paragraph, which
 * cuts what is outside it: the dot of the first part of every line is never seen.
 */
const TERM_CLASSES =
	"relative pl-3 before:absolute before:left-0 before:w-3 before:text-center before:content-['·']";

/** The price, the countries and the cap. */
function TermsLine({ terms: { cpm, geo, dailyCap } }: { terms: AdTerms }) {
	const price =
		cpm === null
			? AD_TERMS_TEXT.noPrice
			: AD_TERMS_TEXT.price(PRICE.format(cpm));
	const countries =
		geo.length === 0
			? AD_TERMS_TEXT.allCountries
			: AD_TERMS_TEXT.countries(geo);
	return (
		<p className="mt-0.5 overflow-hidden text-xs text-muted">
			<span className="-ml-3 flex flex-wrap">
				<span className={TERM_CLASSES}>{price}</span>{" "}
				<span className={TERM_CLASSES}>{countries}</span>{" "}
				<span className={TERM_CLASSES}>
					{dailyCap === null
						? AD_TERMS_TEXT.noCap
						: AD_TERMS_TEXT.cap(dailyCap)}
				</span>
			</span>
		</p>
	);
}

/**
 * The column name, read out below `lg` only. There the row is a card (its display changes),
 * and some screen readers then drop the table semantics and the column headers with them.
 * From `lg` the real column header names the cell, so this is gone (`display: none`).
 */
function CardLabel({ text }: { text: string }) {
	return <span className="sr-only lg:hidden">{`${text}: `}</span>;
}

/** Pause or resume, the ad's own statistics, delete. */
function RowActions({ ad, toggling, deleting, onToggle, onAskDelete }: Props) {
	const toggleText = toggling
		? ad.active
			? MY_ADS_TEXT.pausing
			: MY_ADS_TEXT.resuming
		: ad.active
			? MY_ADS_TEXT.pause
			: MY_ADS_TEXT.resume;

	return (
		<div className="flex flex-wrap gap-2 lg:justify-end">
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
			<Link
				to={{ pathname: PATHS.stats, search: adStatsSearch(ad.id) }}
				className={buttonClasses("secondary", "sm", ROW_BUTTON_CLASSES)}
			>
				{MY_ADS_TEXT.statistics} <span className="sr-only">{ad.name}</span>
			</Link>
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
	);
}

/** One ad: a table row from `lg`, a card below it (same element, so one set of buttons). */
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
	return (
		<tr className="border-border max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:gap-x-3 max-lg:gap-y-1 max-lg:rounded-card max-lg:border max-lg:bg-surface max-lg:p-4 lg:border-t">
			<td className="max-lg:col-start-1 max-lg:row-start-1 lg:min-w-56 lg:max-w-xs xl:max-w-lg lg:px-4 lg:py-3">
				{/* A flex box inside the cell: `display: flex` on the td would drop its table role */}
				<div className="flex min-w-0 items-start gap-3 lg:items-center">
					<CreativeThumb preview={ad.preview} />
					<div className="min-w-0 wrap-anywhere">
						<span className="block font-medium text-fg">{ad.name}</span>
						{ad.terms && <TermsLine terms={ad.terms} />}
					</div>
				</div>
			</td>
			<td
				className={cn(
					CARD_DETAIL_CLASSES,
					"max-lg:row-start-2 lg:px-4 lg:py-3",
				)}
			>
				<CardLabel text={MY_ADS_TEXT.columnSize} />
				{sizes}
			</td>
			<td className="max-lg:col-start-2 max-lg:row-start-1 max-lg:text-right lg:px-4 lg:py-3">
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
			<td
				className={cn(
					CARD_DETAIL_CLASSES,
					"max-lg:row-start-3 lg:px-4 lg:py-3 lg:whitespace-nowrap",
				)}
			>
				<CardLabel text={MY_ADS_TEXT.columnCreated} />
				<time dateTime={ad.createdAt}>
					{formatAbsoluteDate(ad.createdAt) ?? MY_ADS_TEXT.none}
				</time>
			</td>
			<td className="max-md:col-span-2 max-md:row-start-4 max-md:pt-2 md:max-lg:col-start-2 md:max-lg:row-start-2 md:max-lg:row-span-2 md:max-lg:self-end lg:px-4 lg:py-3">
				<RowActions
					ad={ad}
					toggling={toggling}
					deleting={deleting}
					onToggle={onToggle}
					onAskDelete={onAskDelete}
				/>
			</td>
		</tr>
	);
}
