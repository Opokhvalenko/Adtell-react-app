import { ADS_DEBUG, ENABLE_REPORTING } from "virtual:ads-config";
import {
	ArrowLeft,
	ChartColumn,
	Info,
	ListChecks,
	LogOut,
	type LucideIcon,
	Megaphone,
	Menu,
	Newspaper,
	Plus,
	Target,
	Wrench,
	X,
} from "lucide-react";
import { type Ref, useEffect, useId, useRef } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useDemoSignIn } from "@/features/auth/useDemoSignIn";
import { cn } from "@/lib/cn";
import { isAuthPath } from "@/lib/redirect";
import { reportError } from "@/reporting/errors";
import { PATHS } from "@/routes/paths";
import { useAuth } from "@/store/auth";
import { Logo } from "./Logo";
import { AuthLink } from "./nav/AuthLink";
import { NavItem, NavItemPlaceholder, type NavLayout } from "./nav/NavItem";
import { NAV_TEXT } from "./nav/navText";
import { useMobileMenu } from "./nav/useMobileMenu";
import ThemeToggle from "./ThemeToggle";

const ADS_DEBUG_PATH = "/ads/debug";

type NavLink = {
	to: string;
	icon: LucideIcon;
	label: string;
	isActive: boolean;
	/** A signed-in link while the session check runs: the phone menu keeps its place */
	isPending?: boolean;
	/** In the bar only from xl: at lg a signed-in reader's tools take the room first */
	isWideOnly?: boolean;
};

/** The size of a small action: shared with the session placeholder, so it is just as big. */
const SMALL_ACTION_BOX =
	"inline-flex items-center gap-2 whitespace-nowrap h-8 pointer-coarse:min-h-11 px-3 rounded-card text-sm font-medium";
const SMALL_ACTION = `${SMALL_ACTION_BOX} transition-colors duration-150 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface`;
/** The one filled action a guest sees: the demo account. */
const PRIMARY_ACTION_CLASSES = `${SMALL_ACTION} bg-accent-solid font-semibold text-on-accent hover:bg-accent-solid-hover aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-accent-solid`;
const SECONDARY_ACTION_CLASSES = `${SMALL_ACTION} border border-border text-fg hover:bg-surface-2`;

/** "public": the reader site, and Ad Demo for a guest; "advertiser": the signed-in tools. */
export type HeaderVariant = "public" | "advertiser";

function useNavLinks(
	isLoggedIn: boolean,
	isChecking: boolean,
	variant: HeaderVariant,
): NavLink[] {
	const { pathname } = useLocation();
	const on = (prefix: string) => pathname.startsWith(prefix);

	const news: NavLink = {
		to: "/",
		icon: Newspaper,
		label: NAV_TEXT.news,
		isActive: pathname === "/" || on("/news"),
	};

	const advertise: NavLink = {
		to: PATHS.advertise,
		icon: Target,
		label: NAV_TEXT.advertise,
		isActive: on(PATHS.advertise),
	};

	const about: NavLink = {
		to: PATHS.about,
		icon: Info,
		label: NAV_TEXT.about,
		isActive: on(PATHS.about),
		isWideOnly: isLoggedIn || isChecking,
	};

	const adDemo: NavLink = {
		to: PATHS.adDemo,
		icon: Megaphone,
		label: NAV_TEXT.adDemo,
		isActive: on(PATHS.adDemo),
	};

	const tools: NavLink[] = [
		...(ENABLE_REPORTING
			? [
					{
						to: PATHS.stats,
						icon: ChartColumn,
						label: NAV_TEXT.stats,
						isActive: on(PATHS.stats),
					},
				]
			: []),
		adDemo,
		{
			to: PATHS.createAd,
			icon: Plus,
			label: NAV_TEXT.createAd,
			isActive: on(PATHS.createAd),
		},
		{
			to: PATHS.myAds,
			icon: ListChecks,
			label: NAV_TEXT.myAds,
			isActive: on(PATHS.myAds),
		},
		// Development builds only; the debug page lives in the advertiser shell
		...(ADS_DEBUG
			? [
					{
						to: ADS_DEBUG_PATH,
						icon: Wrench,
						label: NAV_TEXT.debug,
						isActive: on(ADS_DEBUG_PATH),
					},
				]
			: []),
	];

	// The advertiser shell shows its own tools while the session is checked
	if (variant === "advertiser") {
		const backToSite: NavLink = {
			to: "/",
			icon: ArrowLeft,
			label: NAV_TEXT.backToSite,
			isActive: false,
		};
		return [...tools, backToSite];
	}

	// A visitor with the session hint is most likely signed in: the phone menu keeps a place for
	// each signed-in link, so the answer does not push the page down (as the Sign out placeholder)
	if (!isLoggedIn && isChecking) {
		const pending = tools.map((link) => ({ ...link, isPending: true }));
		return [news, advertise, about, ...pending];
	}
	// The auction is the main thing to see here, so it comes right after the news. Signing in and up
	// are buttons on the right (HeaderActions), not pages of the site
	if (!isLoggedIn) return [news, adDemo, advertise, about];
	return [news, advertise, about, ...tools];
}

type NavLinksProps = {
	links: NavLink[];
	layout: NavLayout;
	onSelect?: () => void;
};

function NavLinks({ links, layout, onSelect }: NavLinksProps) {
	return links.map(({ isPending, isWideOnly, ...link }) =>
		isPending ? (
			<NavItemPlaceholder key={link.to} icon={link.icon} label={link.label} />
		) : (
			<NavItem
				key={link.to}
				{...link}
				layout={layout}
				className={isWideOnly && layout === "row" ? "max-xl:hidden" : undefined}
				onSelect={onSelect}
			/>
		),
	);
}

/** Theme switch plus sign in / up or sign out: right side of the bar, end of the phone menu. */
function HeaderActions({
	isLoggedIn,
	isChecking,
	isSigningOut,
	onSignOut,
	isStartingDemo,
	onDemo,
	showDemo,
	onSelect,
	signOutRef,
	returnHere,
	stacked = false,
}: {
	isLoggedIn: boolean;
	isSigningOut: boolean;
	isStartingDemo: boolean;
	onDemo: () => void;
	/** Off on sign-in and sign-up: the form there has the same button */
	showDemo: boolean;
	/** The session check is still running: only this area waits, the rest of the header does not */
	isChecking: boolean;
	onSignOut: () => void;
	onSelect?: () => void;
	/** The bar's Sign out: where focus goes after a demo sign-in from the bar */
	signOutRef?: Ref<HTMLButtonElement>;
	/** Signing in from here leads back to this page */
	returnHere: boolean;
	stacked?: boolean;
}) {
	return (
		<div
			data-testid="header-actions"
			className={cn(
				"flex items-center gap-2",
				// The theme switch and the demo button do not fit side by side on the narrowest phones
				stacked &&
					"mt-2 justify-between border-t border-border pt-3 max-[23rem]:flex-col max-[23rem]:items-start",
			)}
		>
			<ThemeToggle />
			{isChecking ? (
				// Keeps the buttons' place while the session check runs, so nothing jumps. Only a
				// visitor with the session hint waits here, so it takes Sign out's shape: the same
				// box and words, unseen, so it is exactly as wide at any font size. Hidden from
				// screen readers, so «Sign out» is not read out before it is a button
				<span
					aria-hidden="true"
					data-testid="auth-placeholder"
					className={`${SMALL_ACTION_BOX} border border-transparent bg-surface-2 animate-pulse`}
				>
					<LogOut className="invisible size-4 shrink-0" />
					<span className="invisible">{NAV_TEXT.signOut}</span>
				</span>
			) : isLoggedIn ? (
				<button
					ref={signOutRef}
					type="button"
					onClick={onSignOut}
					disabled={isSigningOut}
					className={SECONDARY_ACTION_CLASSES}
				>
					<LogOut aria-hidden="true" className="size-4 shrink-0" />
					<span>{isSigningOut ? NAV_TEXT.signingOut : NAV_TEXT.signOut}</span>
				</button>
			) : (
				<span className="flex flex-wrap items-center justify-end gap-2 max-[23rem]:justify-start">
					<AuthLink
						to="/register"
						returnHere={returnHere}
						onSelect={onSelect}
						className={SECONDARY_ACTION_CLASSES}
					>
						{NAV_TEXT.signUp}
					</AuthLink>
					<AuthLink
						to="/login"
						returnHere={returnHere}
						onSelect={onSelect}
						className={SECONDARY_ACTION_CLASSES}
					>
						{NAV_TEXT.signIn}
					</AuthLink>
					{showDemo && (
						<button
							type="button"
							// Not `disabled`: a disabled button drops keyboard focus to <body>, and after an
							// error the visitor should still be on it
							onClick={isStartingDemo ? undefined : onDemo}
							aria-disabled={isStartingDemo || undefined}
							className={PRIMARY_ACTION_CLASSES}
						>
							{isStartingDemo ? NAV_TEXT.pending : NAV_TEXT.tryDemo}
						</button>
					)}
				</span>
			)}
		</div>
	);
}

/** A failed header action (sign-out, demo sign-in) with a way to retry it, under the bar. */
function HeaderAlert({
	message,
	onRetry,
	retrying,
	retryRef,
}: {
	message: string;
	onRetry: () => void;
	/** Sign-out keeps its message up while retrying; a demo retry clears it (and this button) at once */
	retrying?: boolean;
	retryRef?: Ref<HTMLButtonElement>;
}) {
	return (
		<div role="alert" className="border-t border-border bg-surface">
			{/* Same width and padding as the bar above, so the text lines up with the logo */}
			<div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 sm:px-6">
				<p className="text-sm text-danger">{message}</p>
				<Button
					ref={retryRef}
					type="button"
					variant="secondary"
					size="sm"
					onClick={onRetry}
					disabled={retrying}
				>
					{NAV_TEXT.tryAgain}
				</Button>
			</div>
		</div>
	);
}

function MenuIcon({ isOpen }: { isOpen: boolean }) {
	const Icon = isOpen ? X : Menu;
	return <Icon aria-hidden="true" className="size-5" />;
}

export default function Header({
	variant = "public",
	returnHere = false,
}: {
	variant?: HeaderVariant;
	/** Signing in from here leads back to this page */
	returnHere?: boolean;
}) {
	const {
		isLoggedIn,
		isLoading,
		logoutPending,
		logoutFailed,
		logout,
		completeLogout,
		clearLogoutError,
	} = useAuth();
	const navigate = useNavigate();
	const links = useNavLinks(isLoggedIn, isLoading, variant);
	// No placeholders in the bar: links arriving in its one row do not move the page down
	const barLinks = links.filter((link) => !link.isPending);
	const { pathname } = useLocation();
	const menu = useMobileMenu();
	const panelId = useId();
	// One hook for the bar and the phone menu: both buttons wait together
	const demo = useDemoSignIn();
	const { clearError: clearDemoError } = demo;
	const showDemo = !isAuthPath(pathname);
	const signOutRef = useRef<HTMLButtonElement>(null);
	const demoRetryRef = useRef<HTMLButtonElement>(null);
	// A demo start made with focus on a control: "requested" at the press, "running" once this
	// sign-in is seen waiting, acted on when it ends. The effects of an earlier attempt can run
	// after the press (a busy page runs them in a later task): such a stale run sees
	// `pending = false` with "requested" and is ignored. Every press sets the flag again, so a
	// missed step never leaves it stuck
	const focusAfterDemo = useRef<"idle" | "requested" | "running">("idle");

	// A failed sign-out or demo message belongs to the page it happened on
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on every route change by design
	useEffect(() => {
		clearLogoutError();
		clearDemoError();
	}, [pathname, clearLogoutError, clearDemoError]);

	// The control a demo was started from can unmount (the bar's button once signed in, «Try again»
	// as soon as it is pressed), and focus falls to <body>. Then: signed in → Sign out, which takes
	// the button's place, or the menu button where the bar is hidden (phones); failed → «Try again»
	// in the new message. While «Try again» runs, focus is on <body>; the status line says it is
	// waiting. Focus that is still somewhere (the menu button after the phone menu,
	// anything the visitor moved to meanwhile) is left alone
	const { buttonRef: menuButtonRef } = menu;
	useEffect(() => {
		if (demo.pending) {
			if (focusAfterDemo.current === "requested")
				focusAfterDemo.current = "running";
			return;
		}
		if (focusAfterDemo.current !== "running") return;
		focusAfterDemo.current = "idle";
		const active = document.activeElement;
		if (active !== null && active !== document.body) return;
		const target = isLoggedIn ? signOutRef.current : demoRetryRef.current;
		target?.focus();
		// focus() on a hidden element does nothing
		if (isLoggedIn && document.activeElement !== target) {
			menuButtonRef.current?.focus();
		}
	}, [demo.pending, isLoggedIn, menuButtonRef]);

	function handleDemo() {
		// Both buttons already refuse while waiting; this keeps the focus flag in step with a real start
		if (demo.pending) return;
		// From the phone menu: close it, focus on the menu button. Otherwise: see the effect above
		if (menu.isOpen) menu.closeAndFocus();
		// A mouse click in Safari and Firefox focuses nothing: then focus is not moved afterwards either
		const active = document.activeElement;
		focusAfterDemo.current =
			active !== null && active !== document.body ? "requested" : "idle";
		// Only the latest action's message is shown
		clearLogoutError();
		void demo.start();
	}

	async function handleSignOut() {
		// While the request runs, and if it fails, focus is on the menu button, not on <body>;
		// the page change after it moves focus to the new page's title (`usePageFocus`)
		menu.closeAndFocus();
		// The server must end the session first; otherwise the reader stays signed in and is told so
		if (!(await logout())) return;
		// Leave a signed-in-only page before the store says "signed out": committed synchronously,
		// so the auth guard on /stats never gets to send the reader to /login on the way out
		try {
			await navigate("/", { replace: true, flushSync: true });
		} catch (e: unknown) {
			reportError(e, { where: "logout:navigate" });
		} finally {
			// The server session is already gone: never leave the UI showing "signed in"
			completeLogout();
		}
	}

	return (
		<header className="sticky top-0 z-50 border-b border-border bg-surface/90 backdrop-blur-md">
			<div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
				<div className="flex min-w-0 items-center gap-6">
					<Link
						to="/"
						className="flex items-center rounded-card text-base pointer-coarse:min-h-11 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
					>
						<Logo />
					</Link>
					{variant === "advertiser" && (
						<span className="hidden sm:inline-flex h-6 items-center rounded-control border border-border px-2 text-xs font-medium text-muted">
							{NAV_TEXT.advertiserBadge}
						</span>
					)}

					{/* A touch screen gets the menu up to xl: its 44 px targets overflow the bar at lg
					    (useMobileMenu's INLINE_NAV_QUERY follows the same rule) */}
					<nav
						aria-label={
							variant === "advertiser"
								? NAV_TEXT.advertiserNav
								: NAV_TEXT.mainNav
						}
						className="hidden lg:flex pointer-coarse:max-xl:hidden items-center gap-1"
					>
						<NavLinks links={barLinks} layout="row" />
					</nav>
				</div>

				<div className="hidden lg:block pointer-coarse:max-xl:hidden">
					<HeaderActions
						isLoggedIn={isLoggedIn}
						isChecking={isLoading}
						isSigningOut={logoutPending}
						onSignOut={handleSignOut}
						isStartingDemo={demo.pending}
						onDemo={handleDemo}
						showDemo={showDemo}
						returnHere={returnHere}
						signOutRef={signOutRef}
					/>
				</div>

				<button
					ref={menu.buttonRef}
					type="button"
					onClick={menu.toggle}
					aria-expanded={menu.isOpen}
					aria-controls={menu.isOpen ? panelId : undefined}
					// One name; aria-expanded tells whether it is open
					aria-label={NAV_TEXT.menu}
					className="inline-flex lg:hidden pointer-coarse:max-xl:inline-flex size-11 items-center justify-center rounded-card text-fg hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
				>
					<MenuIcon isOpen={menu.isOpen} />
				</button>
			</div>

			{menu.isOpen && (
				<nav
					ref={menu.panelRef}
					id={panelId}
					aria-label={NAV_TEXT.mobileNav}
					// Sticky header: on a short screen (phone in landscape, large text) the panel
					// scrolls itself, otherwise its last items could never be reached
					className="lg:hidden pointer-coarse:max-xl:flex relative border-t border-border px-4 pb-4 pt-3 flex flex-col gap-1 max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain"
				>
					<NavLinks
						links={links}
						layout="stack"
						// A link to the page already open does not change the route, so close here too;
						// focus stays on the menu button instead of dropping to <body>. A new page takes it to
						// its title (`usePageFocus`)
						onSelect={menu.closeAndFocus}
					/>
					<HeaderActions
						isLoggedIn={isLoggedIn}
						isChecking={isLoading}
						isSigningOut={logoutPending}
						onSignOut={handleSignOut}
						isStartingDemo={demo.pending}
						onDemo={handleDemo}
						showDemo={showDemo}
						returnHere={returnHere}
						onSelect={menu.closeAndFocus}
						stacked
					/>
				</nav>
			)}

			{/* The button's new label is not always read out on a focused button: say it once here */}
			<output className="sr-only">
				{demo.pending ? NAV_TEXT.pending : ""}
			</output>

			{logoutFailed ? (
				<HeaderAlert
					message={NAV_TEXT.signOutFailed}
					onRetry={handleSignOut}
					retrying={logoutPending}
				/>
			) : (
				demo.error && (
					<HeaderAlert
						message={demo.error}
						onRetry={handleDemo}
						retryRef={demoRetryRef}
					/>
				)
			)}
		</header>
	);
}
