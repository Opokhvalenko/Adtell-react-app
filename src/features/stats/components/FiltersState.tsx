import { countFilters, type StatsFilters } from "../types";
import { FILTER_TEXT } from "./filterText";
import { OneAdLine } from "./OneAdLine";
import { ResetFilters } from "./ResetFilters";
import { type Failure, TotalsFailed } from "./TotalsFailed";
import { UpdatingSign } from "./UpdatingSign";

type Props = {
	filters: StatsFilters;
	/** Other numbers are on their way. */
	updating: boolean;
	/** The numbers could not be loaded. */
	failure: Failure | undefined;
	onReset: () => void;
	onShowAllAds: () => void;
};

/**
 * Which events the numbers below are of: the filters themselves stand under the chart. The line is
 * always there, so the first filter chosen further down does not move the page under the pointer.
 */
export function FiltersState(props: Props) {
	const { filters, updating, failure, onReset, onShowAllAds } = props;
	const { creativeId, ...others } = filters;
	const count = countFilters(filters);
	// One ad alone is named, with its own way out; with other filters all of them are counted too
	const isOnlyAd = creativeId !== undefined && countFilters(others) === 0;
	return (
		<div className="min-w-0 text-sm text-muted">
			<div className="flex min-h-6 flex-wrap items-center gap-x-3">
				<OneAdLine adId={creativeId} onShowAll={onShowAllAds} />
				{!isOnlyAd && !(failure && count === 0) && (
					<span className={count > 0 ? "text-fg" : undefined}>
						{count > 0 ? FILTER_TEXT.countOn(count) : FILTER_TEXT.noneOn}
					</span>
				)}
				{!isOnlyAd && count > 0 && <ResetFilters onReset={onReset} />}
				{updating && <UpdatingSign />}
				{failure && <TotalsFailed {...failure} />}
			</div>
		</div>
	);
}
