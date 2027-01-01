import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { NAV_TEXT } from "@/components/nav/navText";
import { AUTH_ERROR_TEXT, apiRegister, authErrorMessage } from "@/lib/auth";
import { authLinkTo } from "@/lib/redirect";
import { useAuth } from "@/store/auth";
import AuthForm, {
	AUTH_FIELD_TEXT,
	LOGIN_TEXT,
	REGISTER_TEXT,
} from "./AuthForm";
import { withPrefillEmail } from "./prefillEmail";
import { RegisterSchema, type RegisterValues } from "./schemas";
import { useDemoSignIn } from "./useDemoSignIn";

export default function RegisterForm() {
	const location = useLocation();
	const { hydrate } = useAuth();
	const [pending, setPending] = useState(false);
	// The email goes with its error: a new submit clears both
	const [err, setErr] = useState<{ message: string; email?: string } | null>(
		null,
	);
	const demo = useDemoSignIn();
	// Signing in instead keeps the page the visitor was going to
	const signInLink = authLinkTo("/login", location);

	return (
		<AuthForm<RegisterValues>
			title={REGISTER_TEXT.title}
			subtitle={REGISTER_TEXT.subtitle}
			schema={RegisterSchema}
			submitLabel={REGISTER_TEXT.submit}
			submitting={pending || demo.pending}
			// One message above the two buttons: the last of the two ways in
			submitError={
				err?.message === AUTH_ERROR_TEXT.taken && err.email ? (
					// The account exists: offer signing in, to the same page the visitor was going to,
					// with the email it is about already filled in
					<>
						{err.message}{" "}
						<Link
							to={signInLink.to}
							state={withPrefillEmail(signInLink.state, err.email)}
							className="link"
						>
							{NAV_TEXT.signIn}
						</Link>
					</>
				) : (
					(err?.message ?? demo.error)
				)
			}
			fields={[
				{
					name: "email",
					label: AUTH_FIELD_TEXT.email,
					type: "email",
					autoComplete: "email",
				},
				{
					name: "password",
					label: AUTH_FIELD_TEXT.password,
					type: "password",
					autoComplete: "new-password",
					hint: AUTH_FIELD_TEXT.passwordHint,
				},
				{
					name: "confirmPassword",
					label: AUTH_FIELD_TEXT.confirmPassword,
					type: "password",
					autoComplete: "new-password",
				},
			]}
			footer={
				<>
					<button
						type="button"
						onClick={() => {
							setErr(null);
							void demo.start();
						}}
						disabled={pending || demo.pending}
						className="btn-ghost w-full"
					>
						{LOGIN_TEXT.demo}
					</button>
					<p className="text-sm text-muted text-center">
						{REGISTER_TEXT.haveAccount}{" "}
						<Link {...signInLink} className="link">
							{NAV_TEXT.signIn}
						</Link>
					</p>
				</>
			}
			onSubmit={async (values) => {
				setErr(null);
				demo.clearError();
				setPending(true);
				const email = values.email.trim();
				try {
					await apiRegister(email, values.password);
				} catch (e) {
					setErr({ message: authErrorMessage(e), email });
					setPending(false);
					return;
				}
				// Registration already starts the session (cookies), no separate login needed;
				// PublicOnly (routes) then sends the user to the saved page. The account exists now, so
				// a failed /me must not look like nothing happened (a second submit would say "taken").
				const confirmed = await hydrate();
				setPending(false);
				if (!confirmed) setErr({ message: AUTH_ERROR_TEXT.sessionUnconfirmed });
			}}
		/>
	);
}
