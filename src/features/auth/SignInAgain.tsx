import { NAV_TEXT } from "@/components/nav/navText";
import { Button } from "@/components/ui/Button";
import {
	TEXT_BUTTON_BASE,
	TEXT_BUTTON_CLASSES,
} from "@/components/ui/textButton";
import { useAuth } from "@/store/auth";

type Props = {
	/**
	 * `button`: the small primary button. `link`: looks like the «Try again» it stands beside,
	 * with a finger-sized target. `inline`: inside a sentence, so it keeps the line's height
	 * (WCAG 2.5.8 exempts such a link from the 44 px target).
	 */
	variant?: "button" | "link" | "inline";
};

/**
 * The server session is gone but this tab still shows the reader as signed in, so a plain link to
 * /login would bounce straight back. Ending the session here lets RequireAuth send the reader to
 * sign in and bring them back to this page afterwards.
 */
export function SignInAgain({ variant = "button" }: Props) {
	const endExpiredSession = useAuth((s) => s.endExpiredSession);
	if (variant === "button") {
		return (
			<Button size="sm" variant="primary" onClick={endExpiredSession}>
				{NAV_TEXT.signIn}
			</Button>
		);
	}
	return (
		<button
			type="button"
			className={variant === "link" ? TEXT_BUTTON_CLASSES : TEXT_BUTTON_BASE}
			onClick={endExpiredSession}
		>
			{NAV_TEXT.signIn}
		</button>
	);
}
