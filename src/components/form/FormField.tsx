import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
	type FieldPath,
	type FieldValues,
	get,
	useFormContext,
} from "react-hook-form";
import Input from "../ui/Input";
import PasswordToggle from "./PasswordToggle";

type Props<T extends FieldValues> = {
	name: FieldPath<T>;
	label?: string;
	type?: "text" | "email" | "password";
	autoComplete?: string;
	placeholder?: string;
	disabled?: boolean;
	hint?: string;
};

function useFieldError<T extends FieldValues>(
	name: FieldPath<T>,
): string | undefined {
	const {
		formState: { errors },
	} = useFormContext<T>();
	const err = get(errors, name) as { message?: string } | undefined;
	return err?.message;
}

export default function FormField<T extends FieldValues>(props: Props<T>) {
	if (props.type === "password") return <PasswordField<T> {...props} />;
	return <PlainField<T> {...props} />;
}

function PlainField<T extends FieldValues>({
	name,
	label,
	type = "text",
	autoComplete,
	placeholder,
	disabled,
	hint,
}: Props<T>) {
	const { register } = useFormContext<T>();
	const error = useFieldError<T>(name);

	return (
		<Input
			{...register(name)}
			label={label}
			type={type}
			autoComplete={autoComplete}
			placeholder={placeholder}
			disabled={disabled}
			error={error}
			hint={hint}
		/>
	);
}

/**
 * A password field with a «Show password» button. Shown only until the next submit: it is
 * hidden the moment the form submits (`isSubmitting`) and stays hidden after it (`submitCount`
 * moved on), so a password is never left on screen or read as plain text by a password manager.
 */
function PasswordField<T extends FieldValues>({
	name,
	label,
	autoComplete,
	placeholder,
	disabled,
	hint,
}: Props<T>) {
	const {
		register,
		formState: { submitCount, isSubmitting },
	} = useFormContext<T>();
	const error = useFieldError<T>(name);
	const inputId = `pw-${useId()}`;
	const inputRef = useRef<HTMLInputElement | null>(null);
	// The submit count at which the password was revealed; any later submit hides it again
	const [shownAt, setShownAt] = useState<number | null>(null);
	// A disabled field (e.g. the demo sign-in, which runs outside handleSubmit) forgets the
	// reveal, so it stays hidden when re-enabled. Adjusted during render: no flash of plain text.
	if (disabled && shownAt !== null) setShownAt(null);
	const shown = shownAt === submitCount && !isSubmitting && !disabled;
	const { ref, ...field } = register(name);

	function toggle() {
		const input = inputRef.current;
		const focused = input !== null && input === document.activeElement;
		const start = input?.selectionStart ?? null;
		const end = input?.selectionEnd ?? null;
		// Switch the type now, so the caret can be put back where it was
		flushSync(() => setShownAt(shown ? null : submitCount));
		if (focused && input) input.setSelectionRange(start, end);
	}

	return (
		<Input
			{...field}
			ref={(el) => {
				ref(el);
				inputRef.current = el;
			}}
			id={inputId}
			label={label}
			type={shown ? "text" : "password"}
			autoComplete={autoComplete}
			placeholder={placeholder}
			disabled={disabled}
			error={error}
			hint={hint}
			endSlot={
				<PasswordToggle
					controls={inputId}
					shown={shown}
					onToggle={toggle}
					disabled={disabled}
				/>
			}
		/>
	);
}
