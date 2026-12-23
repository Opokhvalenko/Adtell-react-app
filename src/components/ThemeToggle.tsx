import { type LucideIcon, Monitor, Moon, Sun } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/lib/cn";
import { type Theme, useThemeStore } from "@/store/theme";

export const THEME_TEXT = {
	group: "Theme",
	light: "Light theme",
	dark: "Dark theme",
	system: "System theme",
} as const;

const OPTIONS: { value: Theme; label: string; icon: LucideIcon }[] = [
	{ value: "light", label: THEME_TEXT.light, icon: Sun },
	{ value: "system", label: THEME_TEXT.system, icon: Monitor },
	{ value: "dark", label: THEME_TEXT.dark, icon: Moon },
];

/** Three-way theme switch (light / system / dark) as one small segmented control. */
export default function ThemeToggle({ className }: { className?: string }) {
	const theme = useThemeStore((s) => s.theme);
	const setTheme = useThemeStore((s) => s.setTheme);
	const ensureApplied = useThemeStore((s) => s.ensureApplied);

	useEffect(() => {
		ensureApplied();
	}, [ensureApplied]);

	return (
		<fieldset
			className={cn(
				"inline-flex items-center gap-0.5 rounded-full border border-border p-0.5",
				className,
			)}
		>
			<legend className="sr-only">{THEME_TEXT.group}</legend>
			{OPTIONS.map(({ value, label, icon: Icon }) => {
				const isActive = theme === value;
				return (
					<button
						key={value}
						type="button"
						onClick={() => setTheme(value)}
						aria-pressed={isActive}
						aria-label={label}
						title={label}
						className={cn(
							"inline-flex size-7 pointer-coarse:size-11 items-center justify-center rounded-full transition-colors duration-150",
							"focus:outline-none focus-visible:ring-2 focus-visible:ring-accent",
							isActive ? "bg-surface-2 text-fg" : "text-muted hover:text-fg",
						)}
					>
						<Icon aria-hidden="true" className="size-3.5" />
					</button>
				);
			})}
		</fieldset>
	);
}
