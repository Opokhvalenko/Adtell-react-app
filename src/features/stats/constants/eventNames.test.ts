import { describe, expect, it } from "vitest";
import { OWN_AD_SERVER_ADAPTER, PREBID_ADAPTER } from "@/config/analytics";
import { PREBID_EVENTS } from "../../../../modules/analytics.module.js";
import {
	adapterLabel,
	eventLabel,
	LABELLED_EVENTS,
	NO_VALUE,
} from "./eventNames";

// What the page sends; the backend stores only these (it drops any other name)
const SENT_EVENTS = ["pageLoad", "adModuleLoad", ...PREBID_EVENTS];

describe("event names", () => {
	it("names the events in words", () => {
		expect(eventLabel("bidWon")).toBe("Bid won");
		expect(eventLabel("pageLoad")).toBe("Page view");
		expect(eventLabel("adModuleLoad")).toBe("Ad module loaded");
		expect(eventLabel("adRenderFailed")).toBe("Ad failed to show");
	});

	it("has one label for every event the page sends, and none for anything else", () => {
		expect([...LABELLED_EVENTS].sort()).toEqual([...SENT_EVENTS].sort());
	});

	it("gives every event its own label", () => {
		const labels = LABELLED_EVENTS.map(eventLabel);
		expect(new Set(labels).size).toBe(labels.length);
		for (const raw of LABELLED_EVENTS) expect(eventLabel(raw)).not.toBe(raw);
	});

	// Names come from stored events: prototype keys must not return a function or an object
	it.each(["futureEvent", "constructor", "__proto__", "toString"])(
		"shows an unknown event %s as it is",
		(raw) => {
			expect(eventLabel(raw)).toBe(raw);
			expect(adapterLabel(raw)).toBe(raw);
		},
	);

	it("shows an empty value as a dash", () => {
		expect(eventLabel("")).toBe(NO_VALUE);
		expect(adapterLabel("")).toBe(NO_VALUE);
	});

	it("names the adapters", () => {
		expect(adapterLabel(PREBID_ADAPTER)).toBe("Prebid");
		expect(adapterLabel(OWN_AD_SERVER_ADAPTER)).toBe("AdTell ad");
	});
});
