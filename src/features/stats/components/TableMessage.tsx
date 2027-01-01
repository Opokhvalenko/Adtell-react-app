import { LoadError } from "@/components/LoadError";
import { isSessionExpired } from "@/lib/requestError";
import { statsErrorMessage } from "../api";
import { RETENTION_TEXT } from "./DatesChoice";
import { FILTER_TEXT } from "./filterText";
import { ResetFilters } from "./ResetFilters";
import { TABLE_TEXT } from "./tableText";

type Props = {
	error?: unknown;
	/** The error is shown; otherwise the rows are loading, or there are none. */
	failed: boolean;
	isLoading: boolean;
	/** The whole range is older than the events the backend keeps: no rows means deleted. */
	allDeleted: boolean;
	onRetry?: () => void;
	retrying: boolean;
	/** The retry waits for the network and goes on by itself. */
	paused: boolean;
	/** There when the rows are filtered: no rows then means that nothing matches. */
	onResetFilters?: () => void;
};

/** What stands in place of the rows: loading, an error with its button, or no data. */
export function TableMessage(props: Props) {
	const { failed, isLoading, allDeleted, onResetFilters } = props;
	// The error first: a refetch with no data is «loading» too, and must not swap the focused
	// button away
	if (failed) return <ErrorMessage {...props} />;
	if (isLoading)
		return <div className="table-message text-muted">{TABLE_TEXT.loading}</div>;
	if (!allDeleted && onResetFilters)
		return (
			<div className="table-message flex flex-wrap items-center gap-x-3 text-muted">
				{FILTER_TEXT.noMatch}
				<ResetFilters onReset={onResetFilters} />
			</div>
		);
	return (
		<div className="table-message text-muted">
			{allDeleted ? RETENTION_TEXT.deleted : TABLE_TEXT.empty}
		</div>
	);
}

function ErrorMessage({
	error,
	onRetry,
	retrying,
	paused,
}: Pick<Props, "error" | "onRetry" | "retrying" | "paused">) {
	return (
		<div className="table-message">
			<LoadError
				level={2}
				title={TABLE_TEXT.errorTitle}
				message={statsErrorMessage(error)}
				expired={isSessionExpired(error)}
				retrying={retrying}
				paused={paused}
				onRetry={onRetry}
			/>
		</div>
	);
}
