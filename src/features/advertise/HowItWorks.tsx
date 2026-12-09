import { useId } from "react";
import { ADVERTISE_TEXT, STEPS } from "./text";

/** Upload → auction → impression, in three numbered steps. */
export function HowItWorks() {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId}>
			<h2 id={headingId} className="text-xl font-semibold text-fg">
				{ADVERTISE_TEXT.stepsTitle}
			</h2>
			<p className="mt-1 mb-4 text-sm text-muted">{ADVERTISE_TEXT.stepsSub}</p>
			<ol className="grid gap-3 md:grid-cols-3">
				{STEPS.map((step, index) => (
					<li
						key={step.title}
						className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
					>
						<span
							aria-hidden="true"
							className="flex size-7 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent-ink"
						>
							{index + 1}
						</span>
						<h3 className="font-semibold text-fg">{step.title}</h3>
						<p className="text-sm text-muted">{step.text}</p>
					</li>
				))}
			</ol>
		</section>
	);
}
