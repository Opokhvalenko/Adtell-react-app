import { TEXT_BUTTON_CLASSES } from "@/components/ui/textButton";
import { useAdNames } from "../hooks/useAdNames";
import { FILTER_TEXT } from "./filterText";

type Props = {
	/** The Creative ID the page is filtered by; none: nothing is shown. */
	adId: string | undefined;
	onShowAll: () => void;
};

/** Which ad the whole page is about, by name if it is known: on a phone its filter is folded away. */
export function OneAdLine({ adId, onShowAll }: Props) {
	const names = useAdNames(adId !== undefined);
	if (adId === undefined) return null;
	return (
		<p className="text-sm text-fg wrap-anywhere">
			{FILTER_TEXT.onlyAd(names.get(adId) ?? adId)}
			{" · "}
			<button
				type="button"
				className={`${TEXT_BUTTON_CLASSES} min-h-6 cursor-pointer`}
				onClick={onShowAll}
			>
				{FILTER_TEXT.showAllAds}
			</button>
		</p>
	);
}
