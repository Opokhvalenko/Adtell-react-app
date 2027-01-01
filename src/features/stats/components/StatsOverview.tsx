import { WINS_NOTE } from "@/features/advertise/text";
import { cn } from "@/lib/cn";
import { daysQuery } from "../api";
import { useDaysAnswer } from "../hooks/useStatsDays";
import type { StatsBlock, StatsFilters } from "../types";
import { auctionTotal } from "../utils/auctions";
import { DatesChoice } from "./DatesChoice";
import { FiltersState } from "./FiltersState";
import { MetricTiles } from "./MetricTiles";
import { StatsChart } from "./StatsChart";

type Range = { from: string; to: string };

type Props = {
	/** The dates on screen; the numbers follow `applied`. */
	dates: Range;
	applied: Range & { filters: StatsFilters };
	onDates: (from: string, to: string) => void;
	/** The table's answer: its totals are the cards. */
	data: StatsBlock | undefined;
	isLoading: boolean;
	failed: boolean;
	allDeleted: boolean;
	updating: boolean;
	onResetFilters: () => void;
	onShowAllAds: () => void;
};

/** The first screen of Statistics: the dates, the totals and the chart. */
export function StatsOverview(props: Props) {
	const { dates, applied, onDates, isLoading, failed, allDeleted } = props;
	const block = isLoading || failed ? undefined : props.data;
	const { days, answer } = useDaysAnswer(daysQuery(applied));
	// After an error the chart shows no older numbers, so this card has none either
	const auctions = auctionTotal(days.error ? undefined : answer, block);
	return (
		<>
			<div className="space-y-4">
				<div className="flex flex-col gap-x-6 gap-y-2 sm:flex-row sm:items-start">
					<DatesChoice {...dates} onChange={onDates} />
					{/* Level with the date button, under its label */}
					<div className="min-w-0 sm:pt-7">
						<FiltersState
							// `applied`: the filters that were sent, not a choice still settling
							filters={applied.filters}
							updating={props.updating}
							onReset={props.onResetFilters}
							onShowAllAds={props.onShowAllAds}
						/>
					</div>
				</div>
				<div className="space-y-2">
					<MetricTiles
						totals={block?.totals}
						auctions={auctions}
						filters={block?.filters ?? {}}
						allDeleted={allDeleted}
					/>
					{/* Nothing to compare without a number of auctions; the line keeps its place */}
					<p
						className={cn(
							"text-xs text-muted",
							auctions.value === null && "invisible",
						)}
					>
						{WINS_NOTE}
					</p>
				</div>
			</div>
			<StatsChart {...applied} allDeleted={allDeleted} />
		</>
	);
}
