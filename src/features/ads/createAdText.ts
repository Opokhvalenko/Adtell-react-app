/** Every visible text of the Create ad page (`/ads/create`); the form itself is the backend's. */
export const CREATE_AD_TEXT = {
	title: "Create ad",
	description: "Upload a creative and set its size, price and targeting.",
	frameTitle: "Create Line Item",
	loading: "Loading form…",
	/** No `ready` from the form in time; the link to the form follows. */
	broken: "Couldn’t load the form. Open it in a new tab:",
	fallbackBefore: "If the form doesn’t appear, open it",
	fallbackLink: "in a new tab",
} as const;
