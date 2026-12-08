import { ADS_DEBUG, ENABLE_REPORTING } from "virtual:ads-config";
import {
	ChartColumn,
	Home,
	LogIn,
	LogOut,
	type LucideIcon,
	Megaphone,
	Menu,
	Plus,
	UserPlus,
	Wrench,
	X,
} from "lucide-react";
import { useId } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/cn";
import { useAuth } from "@/store/auth";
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

const LOGOUT_CLASSES =
	"inline-flex items-center gap-2 whitespace-nowrap h-10 px-3 rounded-card text-sm font-medium border border-border text-fg transition-colors duration-150 cursor-pointer select-none hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

function useNavLinks(isLoggedIn: boolean): NavLink[] {
	const { pathname } = useLocation();
	const on = (prefix: string) => pathname.startsWith(prefix);

	if (!isLoggedIn) {
		return [
			{
				to: "/login",
				icon: LogIn,
				label: NAV_TEXT.login,
				isActive: on("/login"),
			},
			{
				to: "/register",
				icon: UserPlus,
				label: NAV_TEXT.register,
				isActive: on("/register"),
			},
		];
	}

	const isAdsDebug = on(ADS_DEBUG_PATH);
	return [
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
			to: "/ads/demo",
			icon: Megaphone,
			label: NAV_TEXT.adDemo,
			isActive: on("/ads/demo"),
		},
		{
			to: "/ads/create",
			icon: Plus,
			label: NAV_TEXT.createAd,
			isActive: on("/ads/create"),
		},
		...(ADS_DEBUG
			? [
					{
						to: isAdsDebug ? "/" : ADS_DEBUG_PATH,
						icon: isAdsDebug ? Home : Wrench,
						label: isAdsDebug ? NAV_TEXT.debugHome : NAV_TEXT.debug,
						// On the debug page this item leads away (to /), so it is not "current"
						isActive: false,
					},
				]
			: []),
	];
}

type NavItemsProps = {
	links: NavLink[];
	layout: NavLayout;
	isLoggedIn: boolean;
	onLogout: () => void;
	onSelect?: () => void;
};

function NavItems({
	links,
	layout,
	isLoggedIn,
	onLogout,
	onSelect,
}: NavItemsProps) {
	return (
		<>
			{links.map((link) => (
				<NavItem key={link.to} {...link} layout={layout} onSelect={onSelect} />
			))}
			<ThemeToggle
				className={cn("px-1", layout === "stack" && "w-full min-h-11")}
			/>
			{isLoggedIn && (
				<button
					type="button"
					onClick={onLogout}
					className={cn(
						LOGOUT_CLASSES,
						layout === "stack" && "w-full justify-start min-h-11",
					)}
				>
					<LogOut aria-hidden="true" className="size-4 shrink-0" />
					<span>{NAV_TEXT.logout}</span>
				</button>
			)}
		</>
	);
}

function MenuIcon({ isOpen }: { isOpen: boolean }) {
	const Icon = isOpen ? X : Menu;
	return <Icon aria-hidden="true" className="size-5" />;
}

export default function Header() {
	const { isLoggedIn, isLoading, logout } = useAuth();
	const navigate = useNavigate();
	const { pathname } = useLocation();
	const links = useNavLinks(isLoggedIn);
	const menu = useMobileMenu();
	const panelId = useId();
	const isHomeActive = pathname === "/";

	function handleLogout() {
		// Keyboard users keep their place: focus goes to the menu button, not to <body>
		menu.closeAndFocus();
		logout();
		navigate("/", { replace: true });
	}

	return (
		<header className="sticky top-0 z-50 border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/80">
			<div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
				<Link
					to="/"
					aria-current={isHomeActive ? "page" : undefined}
					className="flex items-center gap-2.5 rounded-card text-lg font-semibold text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
				>
					<span
						aria-hidden="true"
						className="size-8 shrink-0 rounded-control bg-accent-solid text-white text-sm font-bold flex items-center justify-center"
					>
						N
					</span>
					<span className="whitespace-nowrap">{NAV_TEXT.brand}</span>
				</Link>

				{isLoading ? (
					// Keeps the nav's place while the session check runs, so nothing jumps
					<div
						aria-hidden="true"
						data-testid="nav-placeholder"
						className="h-10 w-10 lg:w-64 rounded-card bg-surface-2 animate-pulse"
					/>
				) : (
					<>
						<nav
							aria-label={NAV_TEXT.mainNav}
							className="hidden lg:flex items-center gap-1"
						>
							<NavItems
								links={links}
								layout="row"
								isLoggedIn={isLoggedIn}
								onLogout={handleLogout}
							/>
						</nav>

						<button
							ref={menu.buttonRef}
							type="button"
							onClick={menu.toggle}
							aria-expanded={menu.isOpen}
							aria-controls={menu.isOpen ? panelId : undefined}
							// One name; aria-expanded tells whether it is open
							aria-label={NAV_TEXT.menu}
							className="lg:hidden inline-flex size-11 items-center justify-center rounded-card border border-border bg-surface text-fg hover:bg-surface-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
						>
							<MenuIcon isOpen={menu.isOpen} />
						</button>
					</>
				)}
			</div>

			{menu.isOpen && !isLoading && (
				<nav
					ref={menu.panelRef}
					id={panelId}
					aria-label={NAV_TEXT.mobileNav}
					// Sticky header: on a short screen (phone in landscape, large text) the panel
					// scrolls itself, otherwise its last items could never be reached
					className="lg:hidden relative border-t border-border px-4 pb-4 pt-3 flex flex-col gap-1 max-h-[calc(100dvh-5.5rem)] overflow-y-auto overscroll-contain"
				>
					<NavItems
						links={links}
						layout="stack"
						isLoggedIn={isLoggedIn}
						onLogout={handleLogout}
						// A link to the page already open does not change the route, so close here too;
						// focus stays on the menu button instead of dropping to <body>
						onSelect={menu.closeAndFocus}
					/>
				</nav>
			)}
		</header>
	);
}
