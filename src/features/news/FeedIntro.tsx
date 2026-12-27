import { Link } from "react-router-dom";
import { PATHS } from "@/routes/paths";

export const FEED_INTRO_TEXT = {
	// Short enough for one line at 320 px; it claims nothing about where each ad comes from,
	// because the own ad server, not Prebid, wins most slots
	link: "The ads here are a live auction demo",
} as const;

/**
 * The look of the info pages' text links (`INFO_LINK`), underlined so it is not told by colour
 * alone. Not imported from there: that module would become one more file in Home's first load,
 * which the stories and the lead picture wait behind.
 */
const INTRO_LINK =
	"rounded-control font-medium text-accent-ink underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** One line under the Home heading: what the ads are, and where to read how they work. */
export function FeedIntro() {
	return (
		<p className="mt-1 text-sm">
			<Link to={PATHS.about} className={INTRO_LINK}>
				{FEED_INTRO_TEXT.link}
			</Link>
		</p>
	);
}
