import { AuthorCredit } from "@/components/AuthorCredit";
import { BACKEND_REPO_URL, FRONTEND_REPO_URL } from "@/config/links";
import { INFO_LINK, InfoArticle, InfoList } from "./InfoParts";
import { ABOUT_TEXT } from "./infoText";

export default function AboutPage() {
	return (
		<InfoArticle
			documentTitle={ABOUT_TEXT.documentTitle}
			title={ABOUT_TEXT.title}
		>
			<p>{ABOUT_TEXT.intro}</p>
			<InfoList items={ABOUT_TEXT.points} />
			<p>{ABOUT_TEXT.stack}</p>
			<p>
				{ABOUT_TEXT.sourceLead}{" "}
				<a
					href={FRONTEND_REPO_URL}
					target="_blank"
					rel="noopener noreferrer"
					className={INFO_LINK}
				>
					{ABOUT_TEXT.frontendRepo}
				</a>
				,{" "}
				<a
					href={BACKEND_REPO_URL}
					target="_blank"
					rel="noopener noreferrer"
					className={INFO_LINK}
				>
					{ABOUT_TEXT.backendRepo}
				</a>
				.
			</p>
			<p className="text-muted">{ABOUT_TEXT.demoNote}</p>
			<AuthorCredit linkClassName={INFO_LINK} />
		</InfoArticle>
	);
}
