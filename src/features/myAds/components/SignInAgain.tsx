import { Button } from "@/components/ui/Button";
import { useAuth } from "@/store/auth";
import { MY_ADS_TEXT } from "../myAdsText";

/**
 * The server session is gone but this tab still shows the reader as signed in, so a plain link to
 * /login would bounce straight back. Ending the session here lets RequireAuth send the reader to
 * sign in and bring them back to this page afterwards.
 */
export function SignInAgain() {
	const endExpiredSession = useAuth((s) => s.endExpiredSession);
	return (
		<Button size="sm" variant="primary" onClick={endExpiredSession}>
			{MY_ADS_TEXT.signIn}
		</Button>
	);
}
