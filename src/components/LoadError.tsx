import { LoaderCircle, RefreshCw } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";
import { useAuth } from "@/store/auth";
import { LOAD_ERROR_TEXT } from "./loadErrorText";
import { NAV_TEXT } from "./nav/navText";
import { Button } from "./ui/Button";
import { OFFLINE_TEXT } from "./wakeUpText";

type Props = {
	/** What could not be loaded. */
	title: string;
	/** 1 when the error stands in place of the whole page. */
	level: 1 | 2 | 3;
	titleRef?: Ref<HTMLHeadingElement>;
	/** Why, in one line; it is read out without the title. */
	message: string;
	retrying: boolean;
	retryingText?: string;
	/** The retry waits for the network and goes on by itself. */
	paused?: boolean;
	/** Only when a second try can help. */
	onRetry?: () => void;
	/** The session is gone: a retry cannot bring it back, so «Sign in» is offered instead. */
	expired?: boolean;
	/** More ways on, beside the button. */
	children?: ReactNode;
};

/** Smaller inside a part that has its own title, so the two do not read as two parts. */
const TITLE_SIZES = {
	1: "text-3xl tracking-tight sm:text-4xl",
	2: "text-base",
	3: "text-sm",
} as const;

/** The one look of «this could not be loaded», for a page and for a part of it. */
export function LoadError({
	title,
	level,
	titleRef,
	message,
	retrying,
	retryingText = LOAD_ERROR_TEXT.retrying,
	paused = false,
	onRetry,
	expired = false,
	children,
}: Props) {
	const Title = `h${level}` as const;
	const progress = paused ? OFFLINE_TEXT : retryingText;
	return (
		// In place of the whole page: a retry that works brings a longer one, so the page's end waits
		<div
			data-page-loading={(retrying && level === 1) || undefined}
			className="max-w-2xl"
		>
			<Title
				ref={titleRef}
				tabIndex={level === 1 ? -1 : undefined}
				className={cn(
					"mb-1 break-words font-semibold text-fg focus:outline-none",
					TITLE_SIZES[level],
				)}
			>
				{title}
			</Title>
			{/* One live element for the error and the retry status, so both are announced. Two lines
			    are reserved on a phone, so the button stays under the finger when the text changes */}
			<p
				role="alert"
				className={cn(
					"mb-4 min-h-10 text-sm sm:min-h-5",
					retrying ? "text-muted" : "text-danger",
				)}
			>
				{retrying && !paused && (
					// Part of the text, so it stays beside the first word when the text wraps
					<LoaderCircle
						aria-hidden="true"
						className="mr-2 inline size-4 animate-spin align-text-bottom"
					/>
				)}
				{retrying ? progress : message}
			</p>
			<div className="flex flex-wrap items-center gap-3">
				<ActionButton
					retrying={retrying}
					expired={expired && !retrying}
					onRetry={onRetry}
				/>
				{children}
			</div>
		</div>
	);
}

/** Both are one Button, so a focused «Try again» whose retry ends in a 401 keeps focus as «Sign in». */
function ActionButton({
	retrying,
	expired,
	onRetry,
}: {
	retrying: boolean;
	expired: boolean;
	onRetry: (() => void) | undefined;
}) {
	// Ends the session in this tab too: `RequireAuth` then asks to sign in and comes back here
	const endExpiredSession = useAuth((s) => s.endExpiredSession);
	if (!expired && !onRetry) return null;
	return (
		<Button
			aria-disabled={retrying || undefined}
			onClick={() => {
				if (expired) endExpiredSession();
				else if (!retrying) onRetry?.();
			}}
		>
			{!expired && <RefreshCw aria-hidden="true" className="size-4" />}
			{expired ? NAV_TEXT.signIn : LOAD_ERROR_TEXT.retry}
		</Button>
	);
}
