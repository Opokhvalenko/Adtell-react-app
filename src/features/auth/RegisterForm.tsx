import { useState } from "react";
import { AUTH_ERROR_TEXT, apiRegister, authErrorMessage } from "@/lib/auth";
import { useAuth } from "@/store/auth";
import AuthForm, { AUTH_FIELD_TEXT, REGISTER_TEXT } from "./AuthForm";
import { RegisterSchema, type RegisterValues } from "./schemas";

export default function RegisterForm() {
	const { hydrate } = useAuth();
	const [pending, setPending] = useState(false);
	const [err, setErr] = useState<string | null>(null);

	return (
		<AuthForm<RegisterValues>
			title={REGISTER_TEXT.title}
			subtitle={REGISTER_TEXT.subtitle}
			schema={RegisterSchema}
			submitLabel={REGISTER_TEXT.submit}
			submitting={pending}
			error={err}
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
				},
				{
					name: "confirmPassword",
					label: AUTH_FIELD_TEXT.confirmPassword,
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
