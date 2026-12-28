import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { API_ORIGIN } from "@/lib/apiBase";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { CREATE_AD_TEXT } from "./createAdText";

/** Same origin in production too (Vercel rewrite), so the page gets the session cookie. */
const FORM_URL = `${API_ORIGIN}/create-lineitem`;

type ResizeMsg = { type: "resize"; height: number };

const MIN_HEIGHT = 600;
/** Height before the form's first `resize` message; the skeleton fills it meanwhile. */
const START_HEIGHT = 1200;
/** The form posts `ready` from its own `load`; without it by then the page counts as broken. */
export const READY_TIMEOUT_MS = 15_000;
const THEME_DEBOUNCE_MS = 50;

function isDarkNow(): boolean {
	return document.documentElement.classList.contains("dark");
}

/**
 * The theme rides in the first URL only, so the form paints in the right colours at once.
 * Later changes go by postMessage: changing `src` would reload the frame and lose the input.
 */
function initialFrameSrc(): string {
	return `${FORM_URL}?theme=${isDarkNow() ? "dark" : "light"}`;
}

function messageType(d: unknown): unknown {
	return d && typeof d === "object"
		? (d as { type?: unknown }).type
		: undefined;
}

function isResizeMsg(d: unknown): d is ResizeMsg {
	return (
		messageType(d) === "resize" &&
		Number.isFinite((d as { height?: unknown }).height)
	);
}

export default function CreateAdShadow() {
	useDocumentTitle(pageTitle(CREATE_AD_TEXT.title));
	const frameRef = useRef<HTMLIFrameElement>(null);
	const [frameSrc] = useState(initialFrameSrc);
	const [ready, setReady] = useState(false);
	const [broken, setBroken] = useState(false);

	useEffect(() => {
		if (ready) return;
		const timer = window.setTimeout(() => setBroken(true), READY_TIMEOUT_MS);
		return () => window.clearTimeout(timer);
	}, [ready]);

	useEffect(() => {
		const expected = new URL(FORM_URL, window.location.origin).origin;

		let lastDark: boolean | undefined;
		let debounceTimer: number | undefined;

		const postTheme = (win: Window) => {
			const dark = isDarkNow();
			if (dark === lastDark) return;
			lastDark = dark;
			try {
				win.postMessage({ type: "theme", dark }, expected);
			} catch {
				// The frame already navigated away from the form; the next load posts the theme again
			}
		};

		const scheduleTheme = (win: Window) => {
			if (debounceTimer !== undefined) window.clearTimeout(debounceTimer);
			debounceTimer = window.setTimeout(
				() => postTheme(win),
				THEME_DEBOUNCE_MS,
			);
		};

		const onMessage = (e: MessageEvent<unknown>) => {
			const win = frameRef.current?.contentWindow;
			if (!win || e.source !== win || e.origin !== expected) return;

			if (isResizeMsg(e.data)) {
				const el = frameRef.current;
				if (el?.style)
					el.style.height = `${Math.max(MIN_HEIGHT, e.data.height)}px`;
				return;
			}
			if (messageType(e.data) === "ready") {
				// A late `ready` (slow cold start) still wins over the timeout: the form did load
				setReady(true);
				setBroken(false);
				lastDark = undefined;
				postTheme(win);
			}
		};

		const mo = new MutationObserver(() => {
			const win = frameRef.current?.contentWindow;
			if (win) scheduleTheme(win);
		});
		mo.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ["class"],
		});

		const onStorage = (e: StorageEvent) => {
			if (e.key === "theme") {
				const win = frameRef.current?.contentWindow;
				if (win) scheduleTheme(win);
			}
		};

		const onThemeCustom: EventListener = () => {
			const win = frameRef.current?.contentWindow;
			if (win) scheduleTheme(win);
		};

		window.addEventListener("message", onMessage);
		window.addEventListener("storage", onStorage);
		window.addEventListener("themechange", onThemeCustom);

		return () => {
			window.removeEventListener("message", onMessage);
			window.removeEventListener("storage", onStorage);
			window.removeEventListener("themechange", onThemeCustom);
			mo.disconnect();
			if (debounceTimer !== undefined) window.clearTimeout(debounceTimer);
		};
	}, []);

	const loading = !ready && !broken;

	return (
		<div className="space-y-6">
			<PageHeader
				title={CREATE_AD_TEXT.title}
				description={CREATE_AD_TEXT.description}
			/>

			<div
				// On a phone the form's own card is the only frame: no second border around it
				className="relative overflow-hidden bg-surface sm:rounded-card sm:border sm:border-border"
				aria-busy={loading}
			>
				{loading && (
					<div className="absolute inset-0 z-10 bg-surface p-6">
						<output className="sr-only">{CREATE_AD_TEXT.loading}</output>
						<div aria-hidden="true" className="animate-pulse space-y-4">
							<div className="h-4 w-32 rounded bg-surface-2" />
							<div className="h-10 w-full rounded-control bg-surface-2" />
							<div className="h-10 w-full rounded-control bg-surface-2" />
							<div className="h-4 w-40 rounded bg-surface-2" />
							<div className="h-10 w-full rounded-control bg-surface-2" />
							<div className="h-32 w-full rounded-control bg-surface-2" />
							<div className="h-10 w-36 rounded-control bg-surface-2" />
						</div>
					</div>
				)}
				{broken && (
					<p role="alert" className="p-6 text-sm text-danger">
						{CREATE_AD_TEXT.broken}{" "}
						<a
							className="link break-all"
							href={FORM_URL}
							target="_blank"
							rel="noreferrer"
						>
							{FORM_URL}
						</a>
					</p>
				)}

				{/* Never display:none: the frame keeps loading, so a late `ready` can still show it */}
				<div
					data-testid="form-frame-wrap"
					className={broken ? "h-0 overflow-hidden" : undefined}
				>
					<iframe
						ref={frameRef}
						src={frameSrc}
						title={CREATE_AD_TEXT.frameTitle}
						className={`block w-full border-0 transition-opacity${ready ? "" : " opacity-0"}`}
						style={{ height: `${START_HEIGHT}px` }}
						inert={!ready}
						// Our own server-rendered form: it needs same-origin for the session cookie. The
						// user's untrusted creative HTML is previewed inside it in a separate iframe whose
						// sandbox is empty, and the API sanitizes it before storing. Top navigation only on
						// a user's click: the form's «See it on the ad demo page» and «Sign in again» links.
						sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-modals allow-top-navigation-by-user-activation"
						referrerPolicy="strict-origin-when-cross-origin"
						allow="clipboard-read; clipboard-write"
					/>
				</div>
			</div>

			<p className="text-center text-xs text-muted">
				{CREATE_AD_TEXT.fallbackBefore}{" "}
				<a
					href={FORM_URL}
					target="_blank"
					rel="noreferrer"
					className="underline"
				>
					{CREATE_AD_TEXT.fallbackLink}
				</a>
				.
			</p>
		</div>
	);
}
