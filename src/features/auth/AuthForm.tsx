import { CircleAlert, LoaderCircle } from "lucide-react";
import type React from "react";
import type {
	DefaultValues,
	FieldPath,
	FieldValues,
	SubmitHandler,
} from "react-hook-form";
import Form from "@/components/form/Form";
import FormField from "@/components/form/FormField";
import { NAV_TEXT } from "@/components/nav/navText";
import { Button, type Variant } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { PASSWORD_MIN } from "./schemas";

export type FieldConfig<T extends FieldValues> = {
	name: FieldPath<T>;
	label: string;
	type?: "text" | "email" | "password";
	autoComplete?: string;
	placeholder?: string;
	disabled?: boolean;
	/** A line under the field, e.g. the password rule; an error takes its place. */
	hint?: string;
};

type AuthFormProps<T extends FieldValues> = {
	schema: Parameters<typeof Form<T>>[0]["schema"];
	fields: FieldConfig<T>[];
	onSubmit: SubmitHandler<T>;
	submitLabel: string;
	title: string;
	subtitle: string;
	defaultValues?: DefaultValues<T>;
	footer?: React.ReactNode;
	/** Shown under the heading: what went wrong with `lead`. */
	error?: React.ReactNode;
	/** Shown above the submit button, where a phone still has it on the screen after the press. */
	submitError?: React.ReactNode;
	submitting?: boolean;
	/** Another way in is running: the form waits, its button keeps its label. */
	locked?: boolean;
	/** `secondary` when `lead` has the main button. */
	submitVariant?: Variant;
	/** Shown above the fields, e.g. a way in without them. */
	lead?: React.ReactNode;
	/** Shown under the heading, e.g. why the visitor was sent here. */
	notice?: React.ReactNode;
	/** A field to focus when the form appears. */
	initialFocus?: FieldPath<T>;
};

/** One pair of words across the site: «Sign in» / «Sign out» (+ «Sign up»), never «Login». */
export const LOGIN_TEXT = {
	title: "Sign in",
	subtitle: "Use the demo account, or sign in with your own.",
	submit: "Sign in",
	demo: NAV_TEXT.tryDemo,
	or: "or",
	noAccount: "Don’t have an account?",
	continueNotice: "Sign in to continue to the page you opened.",
} as const;

export const AUTH_FIELD_TEXT = {
	email: "Email",
	password: "Password",
	confirmPassword: "Confirm password",
	passwordHint: `At least ${PASSWORD_MIN} characters.`,
	pending: NAV_TEXT.pending,
} as const;

export const REGISTER_TEXT = {
	title: "Sign up",
	subtitle: "Create your account to get started.",
	submit: "Create account",
	haveAccount: "Already have an account?",
} as const;

/** Sent with Enter, the form can be answered under the edge of a small screen. At once, never smoothly. */
function showWhole(message: HTMLElement | null) {
	message?.scrollIntoView({ block: "nearest" });
}

function ErrorBox({
	ref,
	className,
	children,
}: {
	ref?: React.Ref<HTMLDivElement>;
	className?: string;
	children: React.ReactNode;
}) {
	return (
		<div
			ref={ref}
			role="alert"
			className={cn(
				"flex items-start gap-2 rounded-card border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200",
				className,
			)}
		>
			<CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
			<p className="font-medium">{children}</p>
		</div>
	);
}

export default function AuthForm<T extends FieldValues>({
	schema,
	fields,
	onSubmit,
	submitLabel,
	title,
	subtitle,
	defaultValues,
	footer,
	error,
	submitError,
	submitting,
	locked,
	submitVariant = "primary",
	lead,
	notice,
	initialFocus,
}: AuthFormProps<T>) {
	useDocumentTitle(pageTitle(title));
	return (
		// The auth layout already draws the card; the form only fills it
		<div className="w-full">
			<div className="mb-6">
				<h1
					tabIndex={-1}
					className="mb-1 text-3xl font-semibold tracking-tight text-fg focus:outline-none sm:text-4xl"
				>
					{title}
				</h1>
				<p className="text-sm text-balance text-muted">{subtitle}</p>
				{notice ? (
					<p className="mt-4 rounded-card bg-surface-2 px-4 py-3 text-sm text-fg">
						{notice}
					</p>
				) : null}
			</div>

			{error ? <ErrorBox className="mb-6">{error}</ErrorBox> : null}

			{lead}

			<Form<T>
				schema={schema}
				defaultValues={defaultValues}
				initialFocus={initialFocus}
				// The field right above `submitError`
				focusAfterSubmit={fields.at(-1)?.name}
				onSubmit={onSubmit}
				className="space-y-6"
			>
				{fields.map((f) => (
					<FormField<T>
						key={String(f.name)}
						name={f.name}
						label={f.label}
						type={f.type}
						autoComplete={f.autoComplete}
						placeholder={f.placeholder}
						disabled={submitting || locked || f.disabled}
						hint={f.hint}
					/>
				))}

				{submitError ? (
					// The margins keep it clear of the sticky header and off the screen's bottom edge
					<ErrorBox ref={showWhole} className="scroll-mt-20 scroll-mb-4">
						{submitError}
					</ErrorBox>
				) : null}

				<Button
					type="submit"
					variant={submitVariant}
					className="w-full"
					disabled={submitting || locked}
				>
					{submitting ? (
						<>
							<LoaderCircle
								aria-hidden="true"
								className="size-4 animate-spin"
							/>
							{AUTH_FIELD_TEXT.pending}
						</>
					) : (
						submitLabel
					)}
				</Button>

				{footer}
			</Form>
		</div>
	);
}
