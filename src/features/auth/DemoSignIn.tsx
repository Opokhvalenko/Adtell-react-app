import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import WakeUpNotice from "@/components/WakeUpNotice";
import { AUTH_FIELD_TEXT, LOGIN_TEXT } from "./AuthForm";

type Props = {
	/** The demo sign-in is running. */
	pending: boolean;
	/** The visitor's own sign-in is running. */
	locked: boolean;
	onStart: () => void;
};

/** The main way in, above the sign-in form: the demo account, then «or». */
export function DemoSignIn({ pending, locked, onStart }: Props) {
	const disabled = pending || locked;
	return (
		<div className="mb-6 space-y-6">
			{/* A new label on a focused button is not always read out (as in the header) */}
			<output className="sr-only">
				{pending ? AUTH_FIELD_TEXT.pending : ""}
			</output>
			<div>
				<Button
					variant="primary"
					className="w-full"
					// Not `disabled`: that would drop keyboard focus to <body> (as in the header)
					onClick={disabled ? undefined : onStart}
					aria-disabled={disabled || undefined}
				>
					{pending ? (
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
				<WakeUpNotice pending={pending} />
			</div>
			<p className="flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
				{LOGIN_TEXT.or}
			</p>
		</div>
	);
}
