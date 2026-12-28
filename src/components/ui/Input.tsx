import { CircleAlert } from "lucide-react";
import { forwardRef, useId } from "react";
import { cn } from "@/lib/cn";

type Props = React.InputHTMLAttributes<HTMLInputElement> & {
	label?: string;
	error?: string;
	hint?: string;
	/** A control drawn inside the field at its end, e.g. the «Show password» button. */
	endSlot?: React.ReactNode;
};

export default forwardRef<HTMLInputElement, Props>(function Input(
	{
		id,
		label,
		error,
		hint,
		endSlot,
		className,
		required,
		type = "text",
		...props
	},
	ref,
) {
	const uid = useId();
	const inputId = id ?? `in-${uid}`;
	const errId = error ? `${inputId}-error` : undefined;
	// The error takes the hint's place, so the hint's id is named only while it is drawn
	const hintId = hint && !error ? `${inputId}-hint` : undefined;

	const base = cn(
		"block w-full h-10 pointer-coarse:min-h-11 rounded-control px-3 text-sm",
		"bg-surface text-fg placeholder:text-muted border border-control",
		"focus:outline-none focus:ring-2 focus:ring-accent/50 focus:border-accent",

		"disabled:opacity-50 disabled:cursor-not-allowed",
	);

	const invalid = !!error;
	const invalidClasses = invalid
		? "border-red-500 focus:border-red-500 focus:ring-red-500"
		: "";

	return (
		<div className="space-y-2">
			{label && (
				<label htmlFor={inputId} className="block text-sm font-medium text-fg">
					{label}
					{required ? <span className="ml-0.5 text-red-600">*</span> : null}
				</label>
			)}

			<div className="relative">
				<input
					ref={ref}
					id={inputId}
					type={type}
					required={required}
					aria-invalid={invalid || undefined}
					aria-describedby={
						[errId, hintId].filter(Boolean).join(" ") || undefined
					}
					aria-errormessage={invalid ? errId : undefined}
					className={cn(
						base,
						invalidClasses,
						endSlot ? "pr-11" : null,
						className,
					)}
					{...props}
				/>
				{endSlot ? (
					<div className="absolute inset-y-0 right-0 flex items-center">
						{endSlot}
					</div>
				) : null}
			</div>

			{invalid ? (
				<div className="flex items-start gap-2" role="alert" aria-live="polite">
					<CircleAlert
						aria-hidden="true"
						className="mt-0.5 size-4 shrink-0 text-red-600 dark:text-red-400"
					/>
					<p id={errId} className="text-sm text-red-600 dark:text-red-400">
						{error}
					</p>
				</div>
			) : hintId ? (
				<p id={hintId} className="text-xs text-muted">
					{hint}
				</p>
			) : null}
		</div>
	);
});
