import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { useOnline } from "@/lib/useOnline";
import { useAuth } from "@/store/auth";

export const SESSION_UNAVAILABLE_TEXT = {
	title: "Server unavailable",
	documentTitle: pageTitle("Server unavailable"),
	body: "Could not check your session. The server may be asleep, or you are offline.",
	offline: "You are offline. Try again when the connection is back.",
	retry: "Try again",
	retrying: "Trying again… This can take up to a minute.",
} as const;

/** Instead of a page that needs sign-in, while the server does not say who is signed in. */
export function SessionUnavailable() {
	const { isLoading: retrying, recheck } = useAuth();
	const online = useOnline();
	const idleText = online
		? SESSION_UNAVAILABLE_TEXT.body
		: SESSION_UNAVAILABLE_TEXT.offline;

	useDocumentTitle(SESSION_UNAVAILABLE_TEXT.documentTitle);

	return (
		<div className="py-16 text-center">
			<CircleAlert
				aria-hidden="true"
				className="mx-auto mb-3 size-8 text-muted"
			/>
			<h1
				tabIndex={-1}
				className="mb-1 text-lg font-semibold text-fg focus:outline-none"
			>
				{SESSION_UNAVAILABLE_TEXT.title}
			</h1>
			{/* One live element for the error and the retry status, so both are announced. Two lines
			    are reserved on a phone, so the button stays under the finger when the text changes */}
			<p
				role="alert"
				className="mb-5 flex min-h-10 items-center justify-center text-sm text-muted sm:min-h-5"
			>
				{/* The icon is part of the text, so it stays beside the first word when the text wraps */}
				<span className="text-balance">
					{retrying && (
						<LoaderCircle
							aria-hidden="true"
							className="mr-2 inline size-4 animate-spin align-text-bottom"
						/>
					)}
					{retrying ? SESSION_UNAVAILABLE_TEXT.retrying : idleText}
				</span>
			</p>
			<Button
				variant="primary"
				aria-disabled={retrying || undefined}
				onClick={() => {
					if (!retrying) recheck();
				}}
			>
				<RefreshCw aria-hidden="true" className="size-4" />
				{SESSION_UNAVAILABLE_TEXT.retry}
			</Button>
		</div>
	);
}
