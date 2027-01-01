import { LoadError } from "@/components/LoadError";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { useOnline } from "@/lib/useOnline";
import { useAuth } from "@/store/auth";

export const SESSION_UNAVAILABLE_TEXT = {
	title: "Server unavailable",
	documentTitle: pageTitle("Server unavailable"),
	body: "Could not check your session. The server may be asleep, or you are offline.",
	offline: "You are offline. Try again when the connection is back.",
	retrying: "Trying again… This can take up to a minute.",
} as const;

/** Instead of a page that needs sign-in, while the server does not say who is signed in. */
export function SessionUnavailable() {
	const { isLoading: retrying, recheck } = useAuth();
	const online = useOnline();

	useDocumentTitle(SESSION_UNAVAILABLE_TEXT.documentTitle);

	return (
		<LoadError
			level={1}
			title={SESSION_UNAVAILABLE_TEXT.title}
			message={
				online
					? SESSION_UNAVAILABLE_TEXT.body
					: SESSION_UNAVAILABLE_TEXT.offline
			}
			retrying={retrying}
			retryingText={SESSION_UNAVAILABLE_TEXT.retrying}
			onRetry={recheck}
		/>
	);
}
