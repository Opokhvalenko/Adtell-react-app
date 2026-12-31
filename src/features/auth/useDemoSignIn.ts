import { useCallback, useRef, useState } from "react";
import { AUTH_ERROR_TEXT, apiDemoLogin, authErrorMessage } from "@/lib/auth";
import { useAuth } from "@/store/auth";

export type DemoSignIn = {
	/** Signs in as the shared demo account; does nothing while a sign-in is already running. */
	start: () => Promise<void>;
	pending: boolean;
	error: string | null;
	clearError: () => void;
};

/**
 * «Try the demo account», shared by the header and the sign-in and sign-up forms. The visitor
 * stays where they are: the header re-renders signed in, PublicOnly moves them off /login, and
 * `DemoNotice` says that it worked.
 */
export function useDemoSignIn(): DemoSignIn {
	const { hydrate, showDemoNotice } = useAuth();
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// The state flag updates on the next render; a quick second click must not send a second request.
	// Per hook, not per page: a request that never ends must not block the other button for good
	const running = useRef(false);

	const start = useCallback(async () => {
		if (running.current) return;
		running.current = true;
		setError(null);
		setPending(true);
		try {
			await apiDemoLogin();
			// If /me does not confirm the session, say so instead of silently re-enabling the button
			if (await hydrate()) showDemoNotice();
			else setError(AUTH_ERROR_TEXT.sessionUnconfirmed);
		} catch (e: unknown) {
			setError(authErrorMessage(e));
		} finally {
			running.current = false;
			setPending(false);
		}
	}, [hydrate, showDemoNotice]);

	const clearError = useCallback(() => setError(null), []);

	return { start, pending, error, clearError };
}
