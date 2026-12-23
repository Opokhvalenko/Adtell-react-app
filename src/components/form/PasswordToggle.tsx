import { Eye, EyeOff } from "lucide-react";

/** One constant name; `aria-pressed` says whether the password is shown. */
export const PASSWORD_TOGGLE_TEXT = {
	show: "Show password",
} as const;

type Props = {
	/** The input this button shows or hides. */
	controls: string;
	shown: boolean;
	onToggle: () => void;
	disabled?: boolean;
};

export default function PasswordToggle({
	controls,
	shown,
	onToggle,
	disabled,
}: Props) {
	const Icon = shown ? EyeOff : Eye;
	return (
		<button
			type="button"
			aria-label={PASSWORD_TOGGLE_TEXT.show}
			aria-pressed={shown}
			aria-controls={controls}
			onClick={onToggle}
			// A mouse press would move focus to the button: keep it (and the caret) in the field.
			// Keyboard users press it with focus already on the button, which is expected.
			onMouseDown={(e) => e.preventDefault()}
			disabled={disabled}
			className="inline-flex size-10 pointer-coarse:size-11 items-center justify-center rounded-control text-muted enabled:hover:bg-surface-2 enabled:hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-50"
		>
			<Icon aria-hidden="true" className="size-4" />
		</button>
	);
}
