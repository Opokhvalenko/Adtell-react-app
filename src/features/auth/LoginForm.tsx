import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { NAV_TEXT } from "@/components/nav/navText";
import { Button } from "@/components/ui/Button";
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
	const demoLocked = pending || demo.pending;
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
			submitting={pending}
			locked={demo.pending}
			submitVariant="secondary"
			lead={
				<div className="mb-6 space-y-6">
					{/* A new label on a focused button is not always read out (as in the header) */}
					<output className="sr-only">
						{demo.pending ? AUTH_FIELD_TEXT.pending : ""}
					</output>
					<Button
						variant="primary"
						className="w-full"
						// Not `disabled`: that would drop keyboard focus to <body> (as in the header)
						onClick={
							demoLocked
								? undefined
								: () => {
										setErr(null);
										void demo.start();
									}
						}
						aria-disabled={demoLocked || undefined}
					>
						{demo.pending ? (
							<>
								<LoaderCircle
									aria-hidden="true"
									className="size-4 animate-spin"
								/>
								{AUTH_FIELD_TEXT.pending}
							</>
						) : (
							LOGIN_TEXT.demo
						)}
					</Button>
					<p className="flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
						{LOGIN_TEXT.or}
					</p>
				</div>
			}
			// One message under the heading: the last of the two ways to sign in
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
			}
		/>
	);
}
