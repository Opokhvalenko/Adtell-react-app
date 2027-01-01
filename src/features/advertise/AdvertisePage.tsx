import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { NAV_TEXT } from "@/components/nav/navText";
import { buttonClasses } from "@/components/ui/Button";
import { pageTitle, useDocumentTitle } from "@/lib/useDocumentTitle";
import { PATHS } from "@/routes/paths";
import { useAuth } from "@/store/auth";
import { AudienceBlock } from "./AudienceBlock";
import { FormatsBlock } from "./FormatsBlock";
import { HowItWorks } from "./HowItWorks";
import { ADVERTISE_TEXT, WHO_SEES_ADS } from "./text";

/** The form is behind a guard: a guest goes to sign-in first and comes back to it. */
function CreateAdLink({ label }: { label: string }) {
	return (
		<Link to={PATHS.createAd} className={buttonClasses("primary")}>
			{label}
		</Link>
	);
}

/** Guest texts until the session check says the reader is signed in (`isLoggedIn` stays false while it runs). */
function useCtaText() {
	const signedIn = useAuth((s) => s.isLoggedIn);
	return signedIn
		? {
				createAd: ADVERTISE_TEXT.createAdSignedIn,
				title: ADVERTISE_TEXT.ctaTitleSignedIn,
				text: ADVERTISE_TEXT.ctaTextSignedIn,
			}
		: {
				createAd: ADVERTISE_TEXT.createAd,
				title: ADVERTISE_TEXT.ctaTitle,
				text: ADVERTISE_TEXT.ctaText,
			};
}

/** Public page that sells the ad slots: audience, formats, how the auction works, one action. */
export default function AdvertisePage() {
	useDocumentTitle(pageTitle(NAV_TEXT.advertise));
	const cta = useCtaText();
	return (
		// text-pretty for every text of the page: no last line of a single word
		<div className="space-y-12 text-pretty">
			<header>
				<p className="text-sm font-semibold text-accent">
					{ADVERTISE_TEXT.eyebrow}
				</p>
				<h1
					tabIndex={-1}
					className="mt-2 text-3xl font-semibold tracking-tight text-fg sm:text-4xl focus:outline-none"
				>
					{ADVERTISE_TEXT.title}
				</h1>
				<p className="mt-3 max-w-2xl text-muted">{ADVERTISE_TEXT.lead}</p>
				<div className="mt-6 flex flex-wrap items-center gap-3">
					<CreateAdLink label={cta.createAd} />
					<Link to={PATHS.adDemo} className={buttonClasses("ghost")}>
						{ADVERTISE_TEXT.seeAuction}
						<ArrowRight aria-hidden="true" className="size-4" />
					</Link>
				</div>
			</header>

			<AudienceBlock />
			<FormatsBlock />
			<HowItWorks />

			<div className="space-y-3">
				<section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
					<div>
						<h2 className="text-xl font-semibold text-fg">{cta.title}</h2>
						<p className="mt-1 text-sm text-muted">{cta.text}</p>
					</div>
					<CreateAdLink label={cta.createAd} />
				</section>
				<p className="text-sm text-muted">{WHO_SEES_ADS}</p>
			</div>
		</div>
	);
}
