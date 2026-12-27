import {
	AUTHOR_GITHUB_URL,
	AUTHOR_LINKEDIN_URL,
	AUTHOR_NAME,
} from "@/config/links";

export const AUTHOR_TEXT = {
	builtBy: `Built by ${AUTHOR_NAME}`,
	github: "GitHub",
	linkedin: "LinkedIn",
} as const;

const PROFILES = [
	{ href: AUTHOR_GITHUB_URL, label: AUTHOR_TEXT.github },
	{ href: AUTHOR_LINKEDIN_URL, label: AUTHOR_TEXT.linkedin },
] as const;

type Props = {
	/** The place's own link look; it must not tell a link by colour alone. */
	readonly linkClassName: string;
};

/** «Built by …» with the author's profiles, the same in the footer and on About. */
export function AuthorCredit({ linkClassName }: Props) {
	return (
		<p>
			<span>{AUTHOR_TEXT.builtBy}</span>
			{PROFILES.map(({ href, label }) => (
				<span key={href}>
					{" · "}
					<a
						href={href}
						target="_blank"
						rel="noopener noreferrer"
						className={linkClassName}
					>
						{label}
					</a>
				</span>
			))}
		</p>
	);
}
