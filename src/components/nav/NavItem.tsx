import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";

/** Shape shared by every header control, so links, the theme toggle and logout line up. */
export const NAV_ITEM_BASE =
	"inline-flex items-center gap-2 whitespace-nowrap px-3 xl:px-4 py-2 rounded-xl text-base font-semibold border shadow-sm transition-all duration-300 ease-in-out backdrop-blur-sm cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-gray-900";

const ACTIVE =
	"bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 text-white border-emerald-400 shadow-2xl hover:from-emerald-400 hover:via-teal-400 hover:to-cyan-400 ring-2 ring-emerald-300/60";
const IDLE =
	"bg-white/90 text-gray-800 border-gray-200 hover:bg-gradient-to-r hover:from-emerald-50 hover:to-cyan-50 hover:text-emerald-700 hover:border-emerald-300 hover:shadow-xl dark:bg-gray-700/90 dark:text-gray-100 dark:border-gray-500 dark:hover:from-emerald-800/30 dark:hover:to-cyan-800/30 dark:hover:text-emerald-200 dark:hover:border-emerald-400";
// Only the inline row grows on hover; in the stacked menu growing items would overlap
const ROW_MOTION = "hover:scale-105 hover:-translate-y-0.5";

export type NavLayout = "row" | "stack";

export function navItemClasses(isActive: boolean, layout: NavLayout): string {
	return cn(
		NAV_ITEM_BASE,
		isActive ? ACTIVE : IDLE,
		layout === "row" ? ROW_MOTION : "w-full justify-start min-h-11",
	);
}

type NavItemProps = {
	to: string;
	icon: string;
	label: string;
	isActive: boolean;
	layout: NavLayout;
	onSelect?: () => void;
};

export function NavItem({
	to,
	icon,
	label,
	isActive,
	layout,
	onSelect,
}: NavItemProps) {
	return (
		<Link
			to={to}
			onClick={onSelect}
			aria-current={isActive ? "page" : undefined}
			className={navItemClasses(isActive, layout)}
		>
			<span aria-hidden="true" className="text-lg">
				{icon}
			</span>
			<span className="tracking-wide">{label}</span>
		</Link>
	);
}
