import { useRef } from "react";
import { Button } from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import { DELETE_DIALOG_TEXT } from "../myAdsText";
import type { Notice } from "../notice";
import type { MyAd } from "../types";
import { NoticeText } from "./NoticeText";
import { WAITING_CLASSES } from "./waiting";

type Props = {
	/** Kept while the dialog animates out, so its title does not go blank. */
	ad: MyAd | null;
	open: boolean;
	pending: boolean;
	error: Notice | null;
	onCancel: () => void;
	onConfirm: () => void;
	afterLeave: () => void;
};

/** While the request runs, Esc and a click outside do nothing: the answer decides what happens. */
function stayOpen(): void {}

export function DeleteAdDialog({
	ad,
	open,
	pending,
	error,
	onCancel,
	onConfirm,
	afterLeave,
}: Props) {
	const cancelRef = useRef<HTMLButtonElement>(null);
	return (
		<Modal
			open={open}
			onClose={pending ? stayOpen : onCancel}
			title={ad ? DELETE_DIALOG_TEXT.title(ad.name) : null}
			size="md"
			initialFocusRef={cancelRef}
			showCloseButton={false}
			afterLeave={afterLeave}
			panelClassName="[overflow-wrap:anywhere]"
		>
			<p className="text-sm text-muted">{DELETE_DIALOG_TEXT.body}</p>
			{error && (
				<div role="alert" className="mt-4">
					<NoticeText notice={error} />
				</div>
			)}
			<div className="mt-5 flex flex-wrap justify-end gap-2">
				<Button
					ref={cancelRef}
					aria-disabled={pending || undefined}
					className={WAITING_CLASSES}
					onClick={() => {
						if (!pending) onCancel();
					}}
				>
					{DELETE_DIALOG_TEXT.cancel}
				</Button>
				<Button
					variant="danger"
					aria-disabled={pending || undefined}
					className={WAITING_CLASSES}
					onClick={() => {
						if (!pending) onConfirm();
					}}
				>
					{pending ? DELETE_DIALOG_TEXT.deleting : DELETE_DIALOG_TEXT.confirm}
				</Button>
			</div>
		</Modal>
	);
}
