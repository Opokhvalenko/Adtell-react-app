import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { NAV_TEXT } from "@/components/nav/navText";
import { AUTH_ERROR_TEXT, apiLogin, authErrorMessage } from "@/lib/auth";
import { authLinkTo, hasPendingRedirect } from "@/lib/redirect";
import { useAuth } from "@/store/auth";
import AuthForm, { AUTH_FIELD_TEXT, LOGIN_TEXT } from "./AuthForm";
import { prefillEmailFrom } from "./prefillEmail";
import { LoginSchema, type LoginValues } from "./schemas";
import { useDemoSignIn } from "./useDemoSignIn";

export default function LoginForm() {
	const location = useLocation();
	const { hydrate } = useAuth();
	const [pending, setPending] = useState(false);
	const [err, setErr] = useState<string | null>(null);
	const demo = useDemoSignIn();
	// Sent here from «already registered» on Sign up: the email is filled in, Password is next
	const email = prefillEmailFrom(location.state);

	async function signIn(address: string, password: string) {
		setErr(null);
		demo.clearError();
		setPending(true);
		try {
			await apiLogin(address, password);
			// Signed in: PublicOnly (routes) now sends the user to the saved page. If /me does not
			// confirm it, say so instead of silently re-enabling the form.
			if (!(await hydrate())) setErr(AUTH_ERROR_TEXT.sessionUnconfirmed);
		} catch (e) {
			setErr(authErrorMessage(e));
		} finally {
			setPending(false);
		}
	}

	return (
		<AuthForm<LoginValues>
			// The form reads its starting values once: a new email means a new form
			key={email ?? ""}
			defaultValues={{ email }}
			initialFocus={email ? "password" : undefined}
			title={LOGIN_TEXT.title}
			subtitle={LOGIN_TEXT.subtitle}
			schema={LoginSchema}
			submitLabel={LOGIN_TEXT.submit}
			submitting={pending || demo.pending}
			// One message under the form: the last of the two ways to sign in
			error={err ?? demo.error}
			notice={
				hasPendingRedirect(location.state, location.search)
					? LOGIN_TEXT.continueNotice
					: null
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
					autoComplete: "current-password",
				},
			]}
			onSubmit={async (values) => {
				await signIn(values.email.trim(), values.password);
			}}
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
						{LOGIN_TEXT.noAccount}{" "}
						<Link
							// Signing up instead keeps the page the visitor was going to
							{...authLinkTo("/register", location)}
							className="link"
						>
							{NAV_TEXT.signUp}
						</Link>
					</p>
				</>
			}
		/>
	);
}
