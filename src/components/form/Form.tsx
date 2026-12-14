import { zodResolver } from "@hookform/resolvers/zod";
import type React from "react";
import { useEffect } from "react";
import {
	type DefaultValues,
	type FieldPath,
	type FieldValues,
	FormProvider,
	type SubmitHandler,
	type UseFormReturn,
	useForm,
} from "react-hook-form";
import type { z } from "zod";

type Props<TFieldValues extends FieldValues> = {
	/** Input and output are the form values: the schema validates, it does not transform. */
	schema: z.ZodType<TFieldValues, TFieldValues>;
	defaultValues?: DefaultValues<TFieldValues>;
	onSubmit: SubmitHandler<TFieldValues>;
	className?: string;
	children?:
		| React.ReactNode
		| ((
				methods: UseFormReturn<TFieldValues, unknown, TFieldValues>,
		  ) => React.ReactNode);
	mode?: "onSubmit" | "onBlur" | "onChange" | "onTouched" | "all";
	/** A field to focus once, when the form appears (e.g. Password when Email is already filled). */
	initialFocus?: FieldPath<TFieldValues>;
};

export default function Form<TFieldValues extends FieldValues>({
	schema,
	defaultValues,
	onSubmit,
	className,
	children,
	mode = "onTouched",
	initialFocus,
}: Props<TFieldValues>) {
	const methods = useForm<TFieldValues, unknown, TFieldValues>({
		resolver: zodResolver(schema),
		defaultValues,
		mode,
	});

	const { setFocus } = methods;
	// Focus is the DOM's, not React state: an effect, once on mount (setFocus is stable)
	useEffect(() => {
		if (initialFocus) setFocus(initialFocus);
	}, [initialFocus, setFocus]);

	const rendered =
		typeof children === "function" ? children(methods) : children;

	return (
		<FormProvider {...methods}>
			<form
				className={className}
				onSubmit={methods.handleSubmit(onSubmit)}
				noValidate
			>
				{rendered}
			</form>
		</FormProvider>
	);
}
