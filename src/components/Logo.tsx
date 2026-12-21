import { cn } from "@/lib/cn";
import LogoMark from "./logo-mark.svg?react";

export const BRAND_NAME = "AdTell";

/**
 * The brand mark and name: one accent square with the «A» of the favicon, then «AdTell».
 * The square is decorative (`aria-hidden`), so the name alone labels the home link.
 * `logo-mark.svg` is `aria-hidden` as well: Biome's `noSvgWithoutTitle` wants that or a `<title>`,
 * and a title would add a tooltip and a second «AdTell» to the link.
 */
export function Logo({ className }: { className?: string }) {
	return (
		<span className={cn("flex items-center gap-2", className)}>
			<span
				aria-hidden="true"
				className="flex size-6 shrink-0 items-center justify-center rounded-control bg-accent-solid text-on-accent"
			>
				<LogoMark className="size-3" />
			</span>
			<span className="whitespace-nowrap font-semibold tracking-tight text-fg">
				{BRAND_NAME}
			</span>
		</span>
	);
}
