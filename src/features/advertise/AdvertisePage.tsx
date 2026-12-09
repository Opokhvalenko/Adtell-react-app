import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { buttonClasses } from "@/components/ui/Button";
import { PATHS } from "@/routes/paths";
import { AudienceBlock } from "./AudienceBlock";
import { FormatsBlock } from "./FormatsBlock";
import { HowItWorks } from "./HowItWorks";
import { ADVERTISE_TEXT } from "./text";

/** The form is behind a guard: a guest goes to sign-in first and comes back to it. */
function CreateAdLink() {
	return (
		<Link to={PATHS.createAd} className={buttonClasses("primary")}>
			{ADVERTISE_TEXT.createAd}
		</Link>
	);
}

/** Public page that sells the ad slots: audience, formats, how the auction works, one action. */
export default function AdvertisePage() {
	return (
		<div className="space-y-12">
			<header>
				<p className="text-sm font-semibold text-accent">
					{ADVERTISE_TEXT.eyebrow}
				</p>
				<h1 className="mt-2 text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
					{ADVERTISE_TEXT.title}
				</h1>
				<p className="mt-3 max-w-2xl text-muted">{ADVERTISE_TEXT.lead}</p>
				<div className="mt-6 flex flex-wrap items-center gap-3">
					<CreateAdLink />
					<Link to={PATHS.adDemo} className={buttonClasses("ghost")}>
						{ADVERTISE_TEXT.seeAuction}
						<ArrowRight aria-hidden="true" className="size-4" />
					</Link>
				</div>
			</header>

			<AudienceBlock />
			<FormatsBlock />
			<HowItWorks />

			<section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
				<div>
					<h2 className="font-semibold text-fg">{ADVERTISE_TEXT.ctaTitle}</h2>
					<p className="mt-1 text-sm text-muted">{ADVERTISE_TEXT.ctaText}</p>
				</div>
				<CreateAdLink />
			</section>
		</div>
	);
}
