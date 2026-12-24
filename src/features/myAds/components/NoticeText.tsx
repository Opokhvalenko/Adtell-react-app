import { SignInAgain } from "@/features/auth/SignInAgain";
import { cn } from "@/lib/cn";
import type { Notice } from "../notice";

export function NoticeText({ notice }: { notice: Notice }) {
	return (
		<span
			className={cn(
				"flex flex-wrap items-center gap-3 text-sm",
				notice.kind === "error" ? "text-danger" : "text-fg",
			)}
		>
			{notice.text}
			{notice.signIn && <SignInAgain />}
		</span>
	);
}
