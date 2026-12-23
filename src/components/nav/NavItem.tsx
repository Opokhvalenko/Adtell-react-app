import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";

/** Shape shared by every header control, so links, the theme toggle and logout line up. */
const NAV_ITEM_BASE =
	"inline-flex items-center gap-2 whitespace-nowrap h-8 pointer-coarse:min-h-11 px-2.5 rounded-control text-sm font-medium transition-colors duration-150 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

const ACTIVE = "bg-accent-soft text-accent-ink";
const IDLE = "text-muted hover:bg-surface-2 hover:text-fg";

export type NavLayout = "row" | "stack";

function navItemClasses(isActive: boolean, layout: NavLayout): string {
	return cn(
		NAV_ITEM_BASE,
		isActive ? ACTIVE : IDLE,
		layout === "stack" && "w-full justify-start h-11 px-3",
	);
}

type NavItemProps = {
	to: string;
	icon: LucideIcon;
	label: string;
	isActive: boolean;
	layout: NavLayout;
	onSelect?: () => void;
};

export function NavItem({
	to,
	icon: Icon,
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
			<Icon aria-hidden="true" className="size-4 shrink-0" />
			<span>{label}</span>
		</Link>
	);
}
