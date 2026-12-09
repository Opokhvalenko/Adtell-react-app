import { type ComponentProps, useEffect, useRef, useState } from "react";
import { Button } from "./Button";

const COPIED_MS = 1500;
const FAILED_MS = 2000;

export const COPY_BUTTON_TEXT = {
	copy: "Copy",
	copied: "Copied!",
	failed: "Failed to copy",
} as const;

type Status = "idle" | "copied" | "failed";

type ButtonLook = Pick<
	ComponentProps<typeof Button>,
	"variant" | "size" | "disabled" | "title" | "aria-label" | "className"
>;

type Props = ButtonLook & {
	/** The text to copy, or a function read only on click (for large values). */
	text: string | (() => string);
	label?: string;
	onCopied?: () => void;
};

export default function CopyButton({
	text,
	label = COPY_BUTTON_TEXT.copy,
	onCopied,
	...buttonProps
}: Props) {
	const [status, setStatus] = useState<Status>("idle");
	// One reset timer: a second click restarts it instead of being cut short by the first
	const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
		undefined,
	);
	// The write is async: the button may be gone (e.g. its row was trimmed) when it settles
	const mounted = useRef(false);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			clearTimeout(resetTimer.current);
		};
	}, []);

	const show = (next: Exclude<Status, "idle">, ms: number) => {
		clearTimeout(resetTimer.current);
		setStatus(next);
		resetTimer.current = setTimeout(() => setStatus("idle"), ms);
	};

	const handleCopy = async () => {
		let copied: boolean;
		try {
			// Inside the try: a missing clipboard API or a throwing `text()` is a failed copy too
			const value = typeof text === "function" ? text() : text;
			await navigator.clipboard.writeText(value);
			copied = true;
		} catch {
			copied = false;
		}
		if (!mounted.current) return;
		show(copied ? "copied" : "failed", copied ? COPIED_MS : FAILED_MS);
		// Outside the try: a throwing callback must not turn a done copy into «Failed to copy»
		if (copied) onCopied?.();
	};

	return (
		<Button {...buttonProps} onClick={handleCopy} aria-live="polite">
			{status === "copied"
				? COPY_BUTTON_TEXT.copied
				: status === "failed"
					? COPY_BUTTON_TEXT.failed
					: label}
		</Button>
	);
}
