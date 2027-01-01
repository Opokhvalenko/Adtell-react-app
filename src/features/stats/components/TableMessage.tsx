import { LoaderCircle } from "lucide-react";
import { NAV_TEXT } from "@/components/nav/navText";
import { Button } from "@/components/ui/Button";
import { isSessionExpired } from "@/lib/requestError";
import { useAuth } from "@/store/auth";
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

/** One element for the error and for «Trying again…», so the button keeps its focus. */
function ErrorMessage({
	error,
	onRetry,
	retrying,
}: Pick<Props, "error" | "onRetry" | "retrying">) {
	const endExpiredSession = useAuth((s) => s.endExpiredSession);
	// A retry cannot bring a dead session back: Sign in is offered instead
	const expired = !retrying && isSessionExpired(error);
	return (
		<div
			role="alert"
			className={`table-message flex flex-wrap items-center gap-3 ${retrying ? "text-muted" : "text-danger"}`}
		>
			<span className="flex items-center gap-2">
				{retrying && (
					<LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
				)}
				{retrying ? TABLE_TEXT.retrying : statsErrorMessage(error)}
			</span>
			{/* Both branches are a Button in the same place, so a focused Try again
			    whose retry ends in a 401 keeps focus as Sign in */}
			{expired ? (
				<Button variant="secondary" size="sm" onClick={endExpiredSession}>
					{NAV_TEXT.signIn}
				</Button>
			) : (
				onRetry && (
					<Button
						variant="secondary"
						size="sm"
						aria-disabled={retrying || undefined}
						onClick={() => {
							if (!retrying) onRetry();
						}}
					>
						{TABLE_TEXT.retry}
					</Button>
				)
			)}
		</div>
	);
}
