import { Link } from "react-router-dom";
import { FRONTEND_REPO_URL } from "@/config/links";
import { PATHS } from "@/routes/paths";
import { AuthorCredit } from "./AuthorCredit";
import { Logo } from "./Logo";

export const FOOTER_TEXT = {
	nav: "Footer",
	tagline: "News with a live header-bidding auction.",
	news: "News",
	advertise: "Advertise",
	adDemo: "Ad Demo",
	about: "About",
	privacy: "Privacy",
	sourceCode: "Source code",
} as const;

const LINK_CLASSES =
	"rounded-control hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
/** Links inside a sentence of the same colour: underlined, and 24 px tall for a finger. */
const CREDIT_LINK_CLASSES = `${LINK_CLASSES} inline-block py-0.5 underline`;

/** Product footer: brand and product links only; the stack and build time live in the README. */
export default function Footer() {
	return (
		<footer className="border-t border-border bg-surface">
			<div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col gap-4 text-sm text-muted md:flex-row md:items-center md:justify-between">
				<div className="flex flex-col gap-1">
					<div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
						<Logo />
						<p>{FOOTER_TEXT.tagline}</p>
					</div>
					<AuthorCredit linkClassName={CREDIT_LINK_CLASSES} />
				</div>
				<nav aria-label={FOOTER_TEXT.nav}>
					<ul className="flex flex-wrap gap-x-5 gap-y-2">
						<li>
							<Link to="/" className={LINK_CLASSES}>
								{FOOTER_TEXT.news}
							</Link>
						</li>
						<li>
							<Link to={PATHS.advertise} className={LINK_CLASSES}>
								{FOOTER_TEXT.advertise}
							</Link>
						</li>
						<li>
							<Link to={PATHS.adDemo} className={LINK_CLASSES}>
								{FOOTER_TEXT.adDemo}
							</Link>
						</li>
						<li>
							<Link to={PATHS.about} className={LINK_CLASSES}>
								{FOOTER_TEXT.about}
							</Link>
						</li>
						<li>
							<Link to={PATHS.privacy} className={LINK_CLASSES}>
								{FOOTER_TEXT.privacy}
							</Link>
						</li>
						<li>
							<a
								href={FRONTEND_REPO_URL}
								target="_blank"
								rel="noopener noreferrer"
								className={LINK_CLASSES}
							>
								{FOOTER_TEXT.sourceCode}
							</a>
						</li>
					</ul>
				</nav>
			</div>
		</footer>
	);
}
