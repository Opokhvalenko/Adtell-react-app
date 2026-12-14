import {
	Description,
	Dialog,
	DialogPanel,
	DialogTitle,
	Transition,
	TransitionChild,
} from "@headlessui/react";
import { Fragment, type PropsWithChildren, useRef } from "react";

export const MODAL_TEXT = { close: "Close" } as const;

type Size = "sm" | "md" | "lg" | "xl" | "2xl" | "5xl";
const sizeMap: Record<Size, string> = {
	sm: "max-w-sm",
	md: "max-w-md",
	lg: "max-w-lg",
	xl: "max-w-xl",
	"2xl": "max-w-2xl",
	"5xl": "max-w-5xl",
};

export type ModalProps = PropsWithChildren<{
	open: boolean;
	onClose: () => void;
	title?: React.ReactNode;
	description?: React.ReactNode;
	initialFocusRef?: React.RefObject<HTMLElement | null>;
	size?: Size;
	panelClassName?: string;
	showHeader?: boolean;
	/** Visible text of the header's close button; it is also its accessible name. */
	closeLabel?: string;
	/** `false` when the dialog has its own way out (e.g. «Cancel»): one label, one action. */
	showCloseButton?: boolean;
	/** Runs once the closing animation has ended and the dialog is gone from the page. */
	afterLeave?: () => void;
}>;

export default function Modal({
	open,
	onClose,
	title,
	description,
	initialFocusRef,
	size = "2xl",
	panelClassName = "",
	showHeader = true,
	closeLabel = MODAL_TEXT.close,
	showCloseButton = true,
	afterLeave,
	children,
}: ModalProps) {
	const closeBtnRef = useRef<HTMLButtonElement>(null);

	return (
		<Transition appear show={open} as={Fragment} afterLeave={afterLeave}>
			<Dialog
				as="div"
				// Above the sticky header (z-50), whatever the DOM order
				className="relative z-60"
				onClose={onClose}
				initialFocus={
					initialFocusRef ?? (showCloseButton ? closeBtnRef : undefined)
				}
			>
				<TransitionChild
					as={Fragment}
					enter="ease-out duration-150"
					enterFrom="opacity-0"
					enterTo="opacity-100"
					leave="ease-in duration-100"
					leaveFrom="opacity-100"
					leaveTo="opacity-0"
				>
					<div className="fixed inset-0 bg-black/50" aria-hidden="true" />
				</TransitionChild>

				<div className="fixed inset-0 overflow-y-auto">
					<div className="flex min-h-full items-center justify-center p-4">
						<TransitionChild
							as={Fragment}
							enter="ease-out duration-150"
							enterFrom="opacity-0 scale-95"
							enterTo="opacity-100 scale-100"
							leave="ease-in duration-100"
							leaveFrom="opacity-100 scale-100"
							leaveTo="opacity-0 scale-95"
						>
							<DialogPanel
								className={[
									"w-full",
									sizeMap[size],
									"rounded-dialog border border-border bg-surface shadow-xl overflow-hidden",
									panelClassName,
								].join(" ")}
							>
								{showHeader && (
									<div className="flex items-center justify-between px-5 py-4 border-b border-border">
										<DialogTitle className="text-lg font-semibold text-fg">
											{title}
										</DialogTitle>
										{showCloseButton && (
											<button
												type="button"
												ref={closeBtnRef}
												onClick={onClose}
												className="btn-ghost h-9 px-3"
											>
												{closeLabel}
											</button>
										)}
									</div>
								)}

								{description && (
									<Description className="px-5 pt-4 text-muted">
										{description}
									</Description>
								)}

								<div className="p-5">{children}</div>
							</DialogPanel>
						</TransitionChild>
					</div>
				</div>
			</Dialog>
		</Transition>
	);
}
