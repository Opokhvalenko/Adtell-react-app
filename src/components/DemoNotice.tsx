import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { isAuthPath } from "@/lib/redirect";
import { useAuth } from "@/store/auth";
import { MAIN_CONTENT_ID } from "./SkipLink";

export const DEMO_NOTICE_TEXT = {
	signedIn: "You are signed in with the demo account.",
	close: "Close message",
} as const;

/**
 * Says once that the demo sign-in worked, until the next page or «Close message». Above every
 * shell: a sign-in from the form changes the shell, and a live region that arrives with its text
 * is often not read out. So the region is always here and only its text changes.
 */
export default function DemoNotice() {
	const { pathname } = useLocation();
	const shown = useAuth((s) => s.isLoggedIn && s.demoNotice);
	const hide = useAuth((s) => s.hideDemoNotice);
	const shownPath = useRef(pathname);

	useEffect(() => {
		const left = shownPath.current;
		if (left === pathname) return;
		shownPath.current = pathname;
		// Leaving the form is the sign-in itself: the message belongs to the page that opens
		if (!isAuthPath(left)) hide();
	}, [pathname, hide]);

	function close() {
		hide();
		// The button goes away with the focus on it
		document.getElementById(MAIN_CONTENT_ID)?.focus({ preventScroll: true });
	}

	return (
		<div
			data-demo-notice={shown || undefined}
			className={cn(
				shown &&
					// Sticky, not fixed: it has its own place after the footer, so it never covers its links
					"sticky bottom-4 z-40 mx-auto my-4 flex w-fit max-w-[calc(100%-2rem)] items-center gap-2 rounded-card border border-control bg-surface py-1 pl-4 pr-1 text-sm text-fg shadow-md",
			)}
		>
			<output data-testid="demo-notice">
				{shown ? DEMO_NOTICE_TEXT.signedIn : null}
			</output>
			{shown && (
				<Button
					variant="ghost"
					size="icon"
					aria-label={DEMO_NOTICE_TEXT.close}
					onClick={close}
				>
					<X aria-hidden="true" className="size-4" />
				</Button>
			)}
		</div>
	);
}
