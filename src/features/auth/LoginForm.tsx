import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
	AUTH_ERROR_TEXT,
	apiDemoLogin,
	apiLogin,
	authErrorMessage,
} from "@/lib/auth";
import { hasPendingRedirect } from "@/lib/redirect";
import { useAuth } from "@/store/auth";
import AuthForm, { LOGIN_TEXT } from "./AuthForm";
import { LoginSchema, type LoginValues } from "./schemas";

export default function LoginForm() {
	const location = useLocation();
	const { hydrate } = useAuth();
	const [pending, setPending] = useState(false);
	const [err, setErr] = useState<string | null>(null);

	async function signIn(request: () => Promise<unknown>) {
		setErr(null);
		setPending(true);
		try {
			await request();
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
			title="Login"
			schema={LoginSchema}
			submitLabel="Login"
			submitting={pending}
			error={err}
			notice={
				hasPendingRedirect(location.state, location.search)
					? LOGIN_TEXT.continueNotice
					: null
			}
			fields={[
				{ name: "email", label: "Email", type: "email", autoComplete: "email" },
				{
					name: "password",
					label: "Password",
					type: "password",
					autoComplete: "current-password",
				},
			]}
			onSubmit={async (values) => {
				await signIn(() => apiLogin(values.email.trim(), values.password));
			}}
			footer={
				<>
					<button
						type="button"
						onClick={() => signIn(apiDemoLogin)}
						disabled={pending}
						className="btn-ghost w-full"
					>
						Try the demo account
					</button>
					<p className="text-sm text-muted text-center">
						Don’t have an account?{" "}
						<Link
							// Signing up instead keeps the page the visitor was going to
							to={{ pathname: "/register", search: location.search }}
							state={location.state}
							className="link"
						>
							Sign up
						</Link>
					</p>
				</>
			}
		/>
	);
}
