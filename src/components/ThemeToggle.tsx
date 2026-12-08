import { Switch } from "@headlessui/react";
import { Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/lib/cn";
import { type Theme, useThemeStore } from "@/store/theme";

export const THEME_TEXT = {
	dark: "Dark theme",
} as const;

export default function ThemeToggle({ className }: { className?: string }) {
	const theme = useThemeStore((s) => s.theme);
	const isDark = useThemeStore((s) => s.isDark);
	const setTheme = useThemeStore((s) => s.setTheme);
	const setSystem = useThemeStore((s) => s.setSystem);
	const ensureApplied = useThemeStore((s) => s.ensureApplied);

	useEffect(() => {
		ensureApplied();
	}, [ensureApplied]);

	const onSwitch = (checked: boolean) => {
		const next: Theme = checked ? "dark" : "light";
		setTheme(next);
	};

	const label =
		theme === "system" ? "System" : theme === "dark" ? "Dark" : "Light";

	return (
		<div className={cn("flex items-center gap-2", className)}>
			<Switch
				checked={isDark}
				onChange={onSwitch}
				className={cn(
					"relative inline-flex h-6 w-11 items-center rounded-full border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
					isDark
						? "bg-accent-solid border-accent-solid"
						: "bg-surface-2 border-border",
				)}
				title={`Theme: ${label}`}
				// The switch is "on" for dark; the icons are decoration, the name says what it does
				aria-label={THEME_TEXT.dark}
			>
				<Sun
					aria-hidden="true"
					className={cn(
						"absolute right-1.5 size-3 text-muted",
						isDark && "opacity-0",
					)}
				/>
				<span
					className={cn(
						"inline-block size-4 rounded-full bg-white shadow-sm transition-transform duration-150",
						isDark ? "translate-x-6" : "translate-x-0.5",
					)}
				/>
				<Moon
					aria-hidden="true"
					className={cn(
						"absolute left-1.5 size-3 text-white",
						!isDark && "opacity-0",
					)}
				/>
			</Switch>

			<button
				type="button"
				onClick={setSystem}
				aria-pressed={theme === "system"}
				className={cn(
					"rounded-control h-7 px-2 text-xs font-medium border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
					theme === "system"
						? "border-accent bg-accent-soft text-accent"
						: "border-border text-muted hover:bg-surface-2 hover:text-fg",
				)}
				title="Follow system theme"
			>
				System
			</button>
		</div>
	);
}
