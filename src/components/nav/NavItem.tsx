import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/cn";

/** Shape of every nav link, in either layout. */
const NAV_ITEM_SHAPE =
	"inline-flex items-center gap-2 whitespace-nowrap rounded-control text-sm font-medium";
const NAV_ITEM_INTERACTIVE =
	"transition-colors duration-150 cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface";

export type NavLayout = "row" | "stack";

/**
 * Size per layout, one set each: `cn` does not merge classes, so two heights on one element
 * would be settled by the order of the CSS file. Row: 32 px, 44 px on touch. Stack (the phone
 * menu): full width, 44 px tall.
 */
const LAYOUT_SHAPE: Record<NavLayout, string> = {
	row: "h-8 pointer-coarse:min-h-11 px-2.5",
	stack: "w-full justify-start h-11 px-3",
};

const ACTIVE = "bg-accent-soft text-accent-ink";
const IDLE = "text-muted hover:bg-surface-2 hover:text-fg";

function navItemClasses(isActive: boolean, layout: NavLayout): string {
	return cn(
		NAV_ITEM_SHAPE,
		LAYOUT_SHAPE[layout],
		NAV_ITEM_INTERACTIVE,
		isActive ? ACTIVE : IDLE,
	);
}

type NavItemProps = {
	to: string;
	icon: LucideIcon;
	label: string;
	isActive: boolean;
	layout: NavLayout;
	className?: string;
	onSelect?: () => void;
};

/**
 * The place of a stacked link that is not known yet: a signed-in link while the session check
 * runs. A quiet block with the link's box, icon and words, the icon and words unseen, so it is
 * exactly as tall at any font size and the menu does not grow when the link arrives. Not a link,
 * not focusable, hidden from screen readers.
 */
export function NavItemPlaceholder({
	icon: Icon,
	label,
}: Pick<NavItemProps, "icon" | "label">) {
	return (
		<span
			aria-hidden="true"
			data-testid="nav-placeholder"
			className={cn(
				NAV_ITEM_SHAPE,
				LAYOUT_SHAPE.stack,
				"bg-surface-2 cursor-default",
			)}
		>
			<Icon className="invisible size-4 shrink-0" />
			<span className="invisible">{label}</span>
		</span>
	);
}

export function NavItem({
	to,
	icon: Icon,
	label,
	isActive,
	layout,
	className,
	onSelect,
}: NavItemProps) {
	return (
		<Link
			to={to}
			onClick={onSelect}
			aria-current={isActive ? "page" : undefined}
			className={cn(navItemClasses(isActive, layout), className)}
		>
			<Icon
				aria-hidden="true"
				// The bar between lg and xl has no room for icons once the text is larger
				className={cn("size-4 shrink-0", layout === "row" && "max-xl:hidden")}
			/>
			<span>{label}</span>
		</Link>
	);
}
