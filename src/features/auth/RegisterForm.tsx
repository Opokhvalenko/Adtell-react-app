import { useState } from "react";
import { AUTH_ERROR_TEXT, apiRegister, authErrorMessage } from "@/lib/auth";
import { useAuth } from "@/store/auth";
import AuthForm from "./AuthForm";
import { RegisterSchema, type RegisterValues } from "./schemas";

export default function RegisterForm() {
	const { hydrate } = useAuth();
	const [pending, setPending] = useState(false);
	const [err, setErr] = useState<string | null>(null);

	return (
		<AuthForm<RegisterValues>
			title="Sign up"
			schema={RegisterSchema}
			submitLabel="Create account"
			submitting={pending}
			error={err}
			fields={[
				{ name: "email", label: "Email", type: "email", autoComplete: "email" },
				{
					name: "password",
					label: "Password",
					type: "password",
					autoComplete: "new-password",
				},
				{
					name: "confirmPassword",
					label: "Confirm Password",
					type: "password",
					autoComplete: "new-password",
				},
			]}
			onSubmit={async (values) => {
				setErr(null);
				setPending(true);
				try {
					await apiRegister(values.email.trim(), values.password);
				} catch (e) {
					setErr(authErrorMessage(e));
					setPending(false);
					return;
				}
				// Registration already starts the session (cookies), no separate login needed;
				// PublicOnly (routes) then sends the user to the saved page. The account exists now, so
				// a failed /me must not look like nothing happened (a second submit would say "taken").
				const confirmed = await hydrate();
				setPending(false);
				if (!confirmed) setErr(AUTH_ERROR_TEXT.sessionUnconfirmed);
			}}
		/>
	);
}
