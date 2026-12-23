import { InfoArticle, InfoList, InfoSection } from "./InfoParts";
import { PRIVACY_TEXT } from "./infoText";

export default function PrivacyPage() {
	return (
		<InfoArticle
			documentTitle={PRIVACY_TEXT.documentTitle}
			title={PRIVACY_TEXT.title}
		>
			<p>{PRIVACY_TEXT.intro}</p>
			<InfoSection title={PRIVACY_TEXT.browserTitle}>
				<InfoList items={PRIVACY_TEXT.browser} />
			</InfoSection>
			<InfoSection title={PRIVACY_TEXT.serverTitle}>
				<InfoList items={PRIVACY_TEXT.server} />
			</InfoSection>
			<InfoSection title={PRIVACY_TEXT.errorsTitle}>
				<p>{PRIVACY_TEXT.errors}</p>
			</InfoSection>
			<InfoSection title={PRIVACY_TEXT.othersTitle}>
				<InfoList items={PRIVACY_TEXT.others} />
			</InfoSection>
			<InfoSection title={PRIVACY_TEXT.consentTitle}>
				<p>{PRIVACY_TEXT.consent}</p>
			</InfoSection>
		</InfoArticle>
	);
}
