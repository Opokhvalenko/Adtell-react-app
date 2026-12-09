import { ADS_DEBUG, ENABLE_REPORTING } from "virtual:ads-config";
import {
	ArrowLeft,
	ChartColumn,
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
import { useId } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/cn";
import { PATHS } from "@/routes/paths";
import { useAuth } from "@/store/auth";
import { Logo } from "./Logo";
import { NavItem, type NavLayout } from "./nav/NavItem";
import { NAV_TEXT } from "./nav/navText";
import { useMobileMenu } from "./nav/useMobileMenu";
import ThemeToggle from "./ThemeToggle";

const ADS_DEBUG_PATH = "/ads/debug";

type NavLink = {
	to: string;
	icon: LucideIcon;
	label: string;
	isActive: boolean;
};

const SMALL_ACTION =
	"inline-flex items-center gap-2 whitespace-nowrap h-8 px-3 rounded-card text-sm font-medium transition-colors duration-150 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface";
const SIGN_IN_CLASSES = `${SMALL_ACTION} bg-accent-solid font-semibold text-on-accent hover:bg-accent-solid-hover`;
const SIGN_UP_CLASSES = `${SMALL_ACTION} border border-border text-fg hover:bg-surface-2`;

const SIGN_OUT_CLASSES =
	"inline-flex items-center gap-2 whitespace-nowrap h-8 px-3 rounded-card text-sm font-medium border border-border text-fg transition-colors duration-150 cursor-pointer select-none hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

/** "public": the reader site (feed, articles); "advertiser": Stats, Create ad, Ad Demo. */
export type HeaderVariant = "public" | "advertiser";

function useNavLinks(isLoggedIn: boolean, variant: HeaderVariant): NavLink[] {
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

	const tools: NavLink[] = [
		...(ENABLE_REPORTING
			? [
					{
						to: "/stats",
						icon: ChartColumn,
						label: NAV_TEXT.stats,
						isActive: on("/stats"),
					},
				]
			: []),
		{
			to: PATHS.adDemo,
			icon: Megaphone,
			label: NAV_TEXT.adDemo,
			isActive: on(PATHS.adDemo),
		},
		{
			to: PATHS.createAd,
			icon: Plus,
			label: NAV_TEXT.createAd,
			isActive: on(PATHS.createAd),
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

	// The advertiser shell shows its own tools while the session is checked; RequireAuth decides
	if (variant === "advertiser") {
		const backToSite: NavLink = {
			to: "/",
			icon: ArrowLeft,
			label: NAV_TEXT.backToSite,
			isActive: false,
		};
		return [...tools, backToSite];
	}

	// Signing in and up are buttons on the right (HeaderActions), not pages of the site
	if (!isLoggedIn) return [news, advertise];
	return [news, advertise, ...tools];
}

type NavLinksProps = {
	links: NavLink[];
	layout: NavLayout;
	onSelect?: () => void;
};

function NavLinks({ links, layout, onSelect }: NavLinksProps) {
	return links.map((link) => (
		<NavItem key={link.to} {...link} layout={layout} onSelect={onSelect} />
	));
}

/** Theme switch plus sign in / up or sign out: right side of the bar, end of the phone menu. */
function HeaderActions({
	isLoggedIn,
	isChecking,
	onAuthPage = false,
	onSignOut,
	onSelect,
	stacked = false,
}: {
	isLoggedIn: boolean;
	/** The session check is still running: only this area waits, the rest of the header does not */
	isChecking: boolean;
	onAuthPage?: boolean;
	onSignOut: () => void;
	onSelect?: () => void;
	stacked?: boolean;
}) {
	return (
		<div
			className={cn(
				"flex items-center gap-2",
				stacked && "mt-2 justify-between border-t border-border pt-3",
			)}
		>
			<ThemeToggle />
			{isChecking ? (
				// Keeps the buttons' place while the session check runs, so nothing jumps
				<span
					aria-hidden="true"
					data-testid="auth-placeholder"
					className="h-8 w-36 rounded-card bg-surface-2 animate-pulse"
				/>
			) : isLoggedIn ? (
				<button type="button" onClick={onSignOut} className={SIGN_OUT_CLASSES}>
					<LogOut aria-hidden="true" className="size-4 shrink-0" />
					<span>{NAV_TEXT.signOut}</span>
				</button>
			) : (
				// On the sign-in and sign-up pages the form is the action; header links would drop ?next=
				!onAuthPage && (
					<span className="flex items-center gap-2">
						<Link to="/register" onClick={onSelect} className={SIGN_UP_CLASSES}>
							{NAV_TEXT.signUp}
						</Link>
						<Link to="/login" onClick={onSelect} className={SIGN_IN_CLASSES}>
							{NAV_TEXT.signIn}
						</Link>
					</span>
				)
			)}
		</div>
	);
}

function MenuIcon({ isOpen }: { isOpen: boolean }) {
	const Icon = isOpen ? X : Menu;
	return <Icon aria-hidden="true" className="size-5" />;
}

export default function Header({
	variant = "public",
}: {
	variant?: HeaderVariant;
}) {
	const { isLoggedIn, isLoading, logout } = useAuth();
	const navigate = useNavigate();
	const links = useNavLinks(isLoggedIn, variant);
	const { pathname } = useLocation();
	const onAuthPage = pathname === "/login" || pathname === "/register";
	const menu = useMobileMenu();
	const panelId = useId();

	function handleSignOut() {
		// Keyboard users keep their place: focus goes to the menu button, not to <body>
		menu.closeAndFocus();
		logout();
		navigate("/", { replace: true });
	}

	return (
		<header className="sticky top-0 z-50 border-b border-border bg-surface/90 backdrop-blur-md">
			<div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
				<div className="flex min-w-0 items-center gap-6">
					<Link
						to="/"
						className="rounded-card text-base focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
					>
						<Logo />
					</Link>
					{variant === "advertiser" && (
						<span className="hidden sm:inline-flex h-6 items-center rounded-control border border-border px-2 text-xs font-medium text-muted">
							{NAV_TEXT.advertiserBadge}
						</span>
					)}

					<nav
						aria-label={
							variant === "advertiser"
								? NAV_TEXT.advertiserNav
								: NAV_TEXT.mainNav
						}
						className="hidden lg:flex items-center gap-1"
					>
						<NavLinks links={links} layout="row" />
					</nav>
				</div>

				<div className="hidden lg:block">
					<HeaderActions
						isLoggedIn={isLoggedIn}
						isChecking={isLoading}
						onAuthPage={onAuthPage}
						onSignOut={handleSignOut}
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
					className="lg:hidden inline-flex size-10 items-center justify-center rounded-card text-fg hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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
					className="lg:hidden relative border-t border-border px-4 pb-4 pt-3 flex flex-col gap-1 max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain"
				>
					<NavLinks
						links={links}
						layout="stack"
						// A link to the page already open does not change the route, so close here too;
						// focus stays on the menu button instead of dropping to <body>
						onSelect={menu.closeAndFocus}
					/>
					<HeaderActions
						isLoggedIn={isLoggedIn}
						isChecking={isLoading}
						onAuthPage={onAuthPage}
						onSignOut={handleSignOut}
						onSelect={menu.closeAndFocus}
						stacked
					/>
				</nav>
			)}
		</header>
	);
}
