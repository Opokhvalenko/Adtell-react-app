import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LoadError } from "@/components/LoadError";
import { NAV_TEXT } from "@/components/nav/navText";
import { buttonClasses } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { isSessionExpired } from "@/lib/requestError";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { PATHS } from "@/routes/paths";
import { isRateLimited } from "./api";
import { AdRow } from "./components/AdRow";
import { DeleteAdDialog } from "./components/DeleteAdDialog";
import { NoticeText } from "./components/NoticeText";
import { MY_ADS_ERROR_TEXT, MY_ADS_TEXT } from "./myAdsText";
import { errorNotice, infoNotice, type Notice } from "./notice";
import type { MyAd } from "./types";
import { useMyAds } from "./useMyAds";

/** Placeholder rows while the list loads; the number only fills the space. */
const SKELETON_ROWS = 3;

function CreateAdLink({ variant }: { variant: "primary" | "secondary" }) {
	return (
		<Link to={PATHS.createAd} className={buttonClasses(variant)}>
			<Plus aria-hidden="true" className="size-4" />
			{NAV_TEXT.createAd}
		</Link>
	);
}

function LoadingList() {
	return (
		<div data-page-loading aria-busy="true" className="space-y-3">
			<p className="sr-only">{MY_ADS_TEXT.loading}</p>
			{Array.from({ length: SKELETON_ROWS }, (_, i) => (
				<div
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed placeholders, never reordered
					key={i}
					aria-hidden="true"
					className="h-16 animate-pulse rounded-card bg-surface-2"
				/>
			))}
		</div>
	);
}

function StateBox({
	loading = false,
	children,
}: {
	/** The list can still come and be longer than this box: the page's end waits for it. */
	loading?: boolean;
	children: React.ReactNode;
}) {
	return (
		<div
			data-page-loading={loading || undefined}
			className="rounded-card border border-border bg-surface p-6"
		>
			{children}
		</div>
	);
}

function loadErrorMessage(error: unknown): string {
	if (isSessionExpired(error)) return MY_ADS_ERROR_TEXT.loadSession;
	if (isRateLimited(error)) return MY_ADS_ERROR_TEXT.busy;
	return MY_ADS_ERROR_TEXT.unavailable;
}

function ListError({
	error,
	retrying,
	paused,
	onRetry,
}: {
	error: unknown;
	retrying: boolean;
	/** The retry waits for the network and goes on by itself. */
	paused: boolean;
	onRetry: () => void;
}) {
	return (
		<StateBox loading={retrying}>
			<LoadError
				level={2}
				title={MY_ADS_ERROR_TEXT.loadTitle}
				message={loadErrorMessage(error)}
				expired={isSessionExpired(error)}
				retrying={retrying}
				paused={paused}
				onRetry={onRetry}
			/>
		</StateBox>
	);
}

function EmptyList() {
	return (
		<StateBox>
			<h2 className="text-xl font-semibold text-fg">
				{MY_ADS_TEXT.emptyTitle}
			</h2>
			<p className="mt-1 mb-4 text-sm text-muted">{MY_ADS_TEXT.emptyBody}</p>
			<CreateAdLink variant="primary" />
		</StateBox>
	);
}

/** What the list does not say by itself: the places in use, and when an ad is shown and to whom. */
function ListNotes({ used, limit }: { used: number; limit?: number | null }) {
	return (
		<div className="max-w-3xl space-y-1 text-sm text-muted">
			{limit ? (
				<p>
					<span className="font-medium tabular-nums text-fg">
						{MY_ADS_TEXT.limitUsed(used, limit)}
					</span>{" "}
					{MY_ADS_TEXT.limitRule}
				</p>
			) : (
				<p>{MY_ADS_TEXT.limitHint}</p>
			)}
			<p>{MY_ADS_TEXT.statesHint}</p>
		</div>
	);
}

const HEAD_CELL = "px-4 py-2 font-medium";

/**
 * «My ads»: the signed-in account's own ads, newest first as the server sends them, with Pause /
 * Resume and Delete. Every change waits for the server; messages go to one live region that is
 * there in every state, so «Ad deleted.» is read out even when the list becomes empty.
 */
export default function MyAdsPage() {
	useDocumentTitle(pageTitle(MY_ADS_TEXT.title));
	const { query, toggling, deleting, setActive, deleteAd } = useMyAds();
	const titleRef = useRef<HTMLHeadingElement>(null);
	const [notice, setNotice] = useState<Notice | null>(null);
	const [dialogAd, setDialogAd] = useState<MyAd | null>(null);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [dialogError, setDialogError] = useState<Notice | null>(null);
	// The row that had focus is gone after a delete: focus goes to the page title instead
	const deletedRef = useRef(false);
	// Read in `afterLeave`, which may run after a new dialog was asked for
	const dialogOpenRef = useRef(false);
	dialogOpenRef.current = dialogOpen;
	/**
	 * The error being retried. A refetch with no data puts the query back to «pending», which
	 * would swap the error box (and the focused Try again) for the skeleton and drop focus.
	 */
	const [retryingAfter, setRetryingAfter] = useState<unknown>(null);

	async function toggle(ad: MyAd) {
		setNotice(null);
		try {
			if (!(await setActive(ad.id, !ad.active))) return;
			// The button's new name is not read out while it keeps focus; this is
			setNotice(
				infoNotice(
					ad.active ? MY_ADS_TEXT.pausedNotice : MY_ADS_TEXT.resumedNotice,
				),
			);
		} catch (error: unknown) {
			setNotice(errorNotice(error, "update"));
		}
	}

	function askDelete(ad: MyAd) {
		setNotice(null);
		setDialogError(null);
		setDialogAd(ad);
		setDialogOpen(true);
	}

	async function confirmDelete() {
		if (!dialogAd) return;
		setDialogError(null);
		try {
			if (!(await deleteAd(dialogAd.id))) return;
			deletedRef.current = true;
			setNotice(infoNotice(MY_ADS_TEXT.deleted));
			setDialogOpen(false);
		} catch (error: unknown) {
			setDialogError(errorNotice(error, "delete"));
		}
	}

	function afterDialogLeave() {
		// Another ad's dialog opened during the closing animation: keep it
		if (!dialogOpenRef.current) setDialogAd(null);
		const rowGone = document.activeElement === document.body;
		if (deletedRef.current || rowGone) titleRef.current?.focus();
		deletedRef.current = false;
	}

	async function retry() {
		const pressed = document.activeElement;
		setRetryingAfter(query.error);
		const result = await query.refetch();
		setRetryingAfter(null);
		// The focused «Try again» is replaced by the list; never pull focus from elsewhere
		const focusLeft =
			document.activeElement === pressed ||
			document.activeElement === document.body;
		if (result.isSuccess && focusLeft) titleRef.current?.focus();
	}

	const ads = query.data?.ads;
	const hasAds = ads !== undefined && ads.length > 0;

	// A failed reload keeps the list already shown and says so in the live region
	const reloadFailed = ads !== undefined && query.isError;

	let body: React.ReactNode;
	if (retryingAfter !== null && ads === undefined) {
		body = (
			<ListError
				error={query.error ?? retryingAfter}
				retrying
				paused={query.isPaused}
				onRetry={() => {}}
			/>
		);
	} else if (query.isPending) {
		body = <LoadingList />;
	} else if (ads === undefined) {
		body = (
			<ListError
				error={query.error}
				retrying={query.isFetching}
				paused={query.isPaused}
				onRetry={() => void retry()}
			/>
		);
	} else if (!hasAds) {
		body = <EmptyList />;
	} else {
		body = (
			<div className="lg:overflow-x-auto lg:overflow-y-hidden lg:rounded-card lg:border lg:border-border lg:bg-surface">
				<table className="w-full text-left text-sm max-lg:block">
					<caption className="sr-only">{MY_ADS_TEXT.title}</caption>
					<thead className="text-xs text-muted max-lg:sr-only">
						<tr>
							<th scope="col" className={HEAD_CELL}>
								{MY_ADS_TEXT.columnAd}
							</th>
							<th scope="col" className={HEAD_CELL}>
								{MY_ADS_TEXT.columnSize}
							</th>
							<th scope="col" className={HEAD_CELL}>
								{MY_ADS_TEXT.columnStatus}
							</th>
							<th scope="col" className={HEAD_CELL}>
								{MY_ADS_TEXT.columnCreated}
							</th>
							<th scope="col" className={HEAD_CELL}>
								<span className="sr-only">{MY_ADS_TEXT.columnActions}</span>
							</th>
						</tr>
					</thead>
					<tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
						{ads.map((ad) => (
							<AdRow
								key={ad.id}
								ad={ad}
								toggling={toggling.has(ad.id)}
								deleting={deleting.has(ad.id)}
								onToggle={(a) => void toggle(a)}
								onAskDelete={askDelete}
							/>
						))}
					</tbody>
				</table>
			</div>
		);
	}

	return (
		<div className="space-y-6">
			<PageHeader
				title={MY_ADS_TEXT.title}
				description={MY_ADS_TEXT.subtitle}
				titleRef={titleRef}
				actions={hasAds ? <CreateAdLink variant="primary" /> : undefined}
			/>
			{hasAds && <ListNotes used={ads.length} limit={query.data?.limit} />}
			<div role="status" aria-live="polite" className="empty:hidden">
				{notice && <NoticeText notice={notice} />}
				{reloadFailed && (
					<NoticeText notice={errorNotice(query.error, "load")} />
				)}
			</div>
			{body}
			<DeleteAdDialog
				ad={dialogAd}
				open={dialogOpen}
				pending={dialogAd !== null && deleting.has(dialogAd.id)}
				error={dialogError}
				onCancel={() => setDialogOpen(false)}
				onConfirm={() => void confirmDelete()}
				afterLeave={afterDialogLeave}
			/>
		</div>
	);
}
