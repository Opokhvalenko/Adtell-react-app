import { Link } from "react-router-dom";
import { FRONTEND_REPO_URL } from "@/config/links";
import { PATHS } from "@/routes/paths";
import { AuthorCredit } from "./AuthorCredit";
import { Logo } from "./Logo";

export const FOOTER_TEXT = {
	nav: "Footer",
	tagline: "News with a live header-bidding auction.",
	news: "News",
	adDemo: "Ad Demo",
	advertise: "Advertise",
	about: "About",
	privacy: "Privacy",
	sourceCode: "Source code",
} as const;

const LINK_CLASSES =
	"rounded-control hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";
/** Links inside a sentence of the same colour: underlined, and 24 px tall for a finger. */
const CREDIT_LINK_CLASSES = `${LINK_CLASSES} inline-block py-0.5 underline`;

/** Links that stand alone: 44 px high on phones and for a finger. */
const NAV_LINK_CLASSES = `${LINK_CLASSES} inline-flex items-center max-md:min-h-11 pointer-coarse:min-h-11`;

/**
 * Product footer: brand and product links only; the stack and build time live in the README.
 * At the bottom of the screen when the page is shorter than that.
 */
export default function Footer() {
	return (
		<footer data-page-end className="mt-auto border-t border-border bg-surface">
			<div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col gap-4 text-sm text-muted md:flex-row md:items-center md:justify-between">
				<div className="flex flex-col gap-1">
					<div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
						<Logo />
						<p>{FOOTER_TEXT.tagline}</p>
					</div>
					<AuthorCredit linkClassName={CREDIT_LINK_CLASSES} />
				</div>
				<nav aria-label={FOOTER_TEXT.nav} className="max-md:@container">
					{/* Two lines of three below lg, so no link stands alone on the last one. They wrap
					    as they can only when the reader's text is too large for three on a phone */}
					<ul className="grid grid-cols-[repeat(3,auto)] @max-[13rem]:flex @max-[13rem]:flex-wrap justify-start gap-x-5 gap-y-2 max-md:gap-y-0 pointer-coarse:gap-y-0 lg:flex">
						<li>
							<Link to="/" className={NAV_LINK_CLASSES}>
								{FOOTER_TEXT.news}
							</Link>
						</li>
						<li>
							<Link to={PATHS.adDemo} className={NAV_LINK_CLASSES}>
								{FOOTER_TEXT.adDemo}
							</Link>
						</li>
						<li>
							<Link to={PATHS.advertise} className={NAV_LINK_CLASSES}>
								{FOOTER_TEXT.advertise}
							</Link>
						</li>
						<li>
							<Link to={PATHS.about} className={NAV_LINK_CLASSES}>
								{FOOTER_TEXT.about}
							</Link>
						</li>
						<li>
							<Link to={PATHS.privacy} className={NAV_LINK_CLASSES}>
								{FOOTER_TEXT.privacy}
							</Link>
						</li>
						<li>
							<a
								href={FRONTEND_REPO_URL}
								target="_blank"
								rel="noopener noreferrer"
								className={NAV_LINK_CLASSES}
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
