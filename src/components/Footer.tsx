import { buildTime } from "virtual:build-info";
import { Link } from "react-router-dom";
import { formatAbsoluteDate } from "@/lib/format";

const FOOTER_LINKS = [
	{ to: "/", label: "Home" },
	{ to: "/ads/demo", label: "Ad Demo" },
	{ to: "/stats", label: "Stats" },
	{ to: "/ads/create", label: "Create ad" },
] as const;

const LINK_CLASSES =
	"rounded-control hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

function builtAt(): string | null {
	const iso =
		buildTime ||
		(typeof __BUILD_TIME__ !== "undefined" ? (__BUILD_TIME__ as string) : "");
	return formatAbsoluteDate(iso);
}

export default function Footer() {
	const built = builtAt();
	return (
		<footer className="border-t border-border bg-surface">
			<div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col gap-3 text-sm text-muted md:flex-row md:items-center md:justify-between">
				<p>
					© {new Date().getFullYear()} News App · React, Vite, TypeScript
					{built && <> · Built {built} UTC</>}
				</p>
				<nav aria-label="Footer">
					<ul className="flex flex-wrap gap-x-5 gap-y-2">
						{FOOTER_LINKS.map((link) => (
							<li key={link.to}>
								<Link to={link.to} className={LINK_CLASSES}>
									{link.label}
								</Link>
							</li>
						))}
					</ul>
				</nav>
			</div>
		</footer>
	);
}
