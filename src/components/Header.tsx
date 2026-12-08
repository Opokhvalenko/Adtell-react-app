import { ADS_DEBUG, ENABLE_REPORTING } from "virtual:ads-config";
import { useId } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { cn } from "@/lib/cn";
import { useAuth } from "@/store/auth";
import { NavItem, type NavLayout, navItemClasses } from "./nav/NavItem";
import { NAV_TEXT } from "./nav/navText";
import { useMobileMenu } from "./nav/useMobileMenu";
import ThemeToggle from "./ThemeToggle";

const ADS_DEBUG_PATH = "/ads/debug";

type NavLink = { to: string; icon: string; label: string; isActive: boolean };

const LOGOUT_CLASSES =
	"inline-flex items-center gap-2 whitespace-nowrap px-3 xl:px-4 py-2 rounded-xl text-base font-semibold border shadow-sm transition-all duration-300 ease-in-out select-none cursor-pointer bg-gradient-to-r from-rose-500 via-pink-500 to-red-500 text-white border-rose-400 hover:from-rose-400 hover:via-pink-400 hover:to-red-400 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-gray-900";

function useNavLinks(isLoggedIn: boolean): NavLink[] {
	const { pathname } = useLocation();
	const on = (prefix: string) => pathname.startsWith(prefix);

	if (!isLoggedIn) {
		return [
			{
				to: "/login",
				icon: "🔑",
				label: NAV_TEXT.login,
				isActive: on("/login"),
			},
			{
				to: "/register",
				icon: "📝",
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
						icon: "📊",
						label: NAV_TEXT.stats,
						isActive: on("/stats"),
					},
				]
			: []),
		{
			to: "/ads/demo",
			icon: "🎯",
			label: NAV_TEXT.adDemo,
			isActive: on("/ads/demo"),
		},
		{
			to: "/ads/create",
			icon: "✨",
			label: NAV_TEXT.createAd,
			isActive: on("/ads/create"),
		},
		...(ADS_DEBUG
			? [
					{
						to: isAdsDebug ? "/" : ADS_DEBUG_PATH,
						icon: "🔧",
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
			<ThemeToggle className={navItemClasses(false, layout)} />
			{isLoggedIn && (
				<button
					type="button"
					onClick={onLogout}
					className={cn(
						LOGOUT_CLASSES,
						layout === "stack" && "w-full justify-start min-h-11",
					)}
				>
					<span aria-hidden="true" className="text-lg">
						🚪
					</span>
					<span className="tracking-wide">{NAV_TEXT.logout}</span>
				</button>
			)}
		</>
	);
}

function MenuIcon({ isOpen }: { isOpen: boolean }) {
	return (
		<svg
			aria-hidden="true"
			viewBox="0 0 24 24"
			className="h-6 w-6"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
		>
			{isOpen ? (
				<path d="M6 6l12 12M18 6L6 18" />
			) : (
				<path d="M4 7h16M4 12h16M4 17h16" />
			)}
		</svg>
	);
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
		<header className="sticky top-0 z-50 glass-effect shadow-2xl border-b border-white/20">
			<div className="absolute inset-0 bg-gradient-to-r from-emerald-500/5 via-teal-500/5 to-cyan-500/5" />
			<div className="absolute bottom-0 left-0 right-0 h-3 bg-gradient-to-r from-transparent via-emerald-500/60 to-transparent" />
			<div className="absolute bottom-0 left-0 right-0 h-2 bg-gradient-to-r from-transparent via-teal-500/40 to-transparent mt-0.5" />
			<div className="absolute bottom-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-cyan-500/30 to-transparent mt-1" />

			<div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-3 lg:py-4 flex items-center justify-between gap-4">
				<Link
					to="/"
					aria-current={isHomeActive ? "page" : undefined}
					className={`text-xl sm:text-2xl font-bold transition-all duration-300 flex items-center gap-3 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
						isHomeActive
							? "text-white bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 px-3 py-2 sm:px-4 shadow-2xl ring-2 ring-emerald-300/60"
							: "bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 bg-clip-text text-transparent hover:from-emerald-400 hover:via-teal-400 hover:to-cyan-400"
					}`}
				>
					<span
						className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center transition-all duration-300 shadow-lg ${
							isHomeActive
								? "bg-white/20 backdrop-blur-sm ring-2 ring-white/30"
								: "bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600"
						}`}
					>
						<span
							aria-hidden="true"
							className="font-bold text-lg text-white drop-shadow-sm"
						>
							N
						</span>
					</span>
					<span className="tracking-wide whitespace-nowrap">
						{NAV_TEXT.brand}
					</span>
				</Link>

				{isLoading ? (
					// Keeps the nav's place while the session check runs, so nothing jumps
					<div
						aria-hidden="true"
						data-testid="nav-placeholder"
						className="h-11 w-11 lg:w-64 rounded-xl bg-white/10 animate-pulse"
					/>
				) : (
					<>
						<nav
							aria-label={NAV_TEXT.mainNav}
							className="hidden lg:flex items-center gap-2 xl:gap-3"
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
							className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl border border-gray-200 bg-white/90 text-gray-800 shadow-sm dark:border-gray-500 dark:bg-gray-700/90 dark:text-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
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
					className="lg:hidden relative border-t border-white/20 px-4 pb-4 pt-3 flex flex-col gap-2 max-h-[calc(100dvh-5.5rem)] overflow-y-auto overscroll-contain"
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
