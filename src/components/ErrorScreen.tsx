import { Button } from "@/components/ui/Button";

export const ERROR_SCREEN_TEXT = {
	title: "Something went wrong",
	body: "This page could not be shown. Reloading usually helps, for example after the site was updated.",
	reload: "Reload page",
} as const;

/**
 * The one error screen of the site: route errors, the render-error boundary and the last-resort
 * Sentry fallback. Fixed text only, and it reports nothing: whoever caught the error reports it,
 * so one error is never sent twice.
 */
export function ErrorScreen() {
	return (
		// It stands in for the whole app, so it carries the page's only main landmark
		<main className="mx-auto max-w-xl p-6">
			<h1 className="mb-2 text-xl font-semibold text-fg">
				{ERROR_SCREEN_TEXT.title}
			</h1>
			<p className="mb-5 text-sm text-muted">{ERROR_SCREEN_TEXT.body}</p>
			<Button type="button" onClick={() => window.location.reload()}>
				{ERROR_SCREEN_TEXT.reload}
			</Button>
		</main>
	);
}
