import * as Sentry from "@sentry/react";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sentryOptions } from "./sentry";

/**
 * Runs the real SDK (sentry.test.ts mocks it) and reads what would leave the browser.
 * Sentry 11 collects the user's IP, cookies and headers unless `dataCollection` says no.
 * One init and one error for the whole file: the SDK is global to the page.
 * Cookies are guarded by the options test only: the browser SDK attaches none to events.
 */

// Wire format of an envelope, typed only as far as these tests read it
type Item = [{ type?: string }, unknown];
type Envelope = [Record<string, unknown>, Item[]];
type SentEvent = {
	sdk?: { settings?: { infer_ip?: string } };
	request?: { headers?: Record<string, string> };
	contexts?: Record<string, unknown>;
	exception?: { values?: { mechanism?: { handled?: boolean } }[] };
};

const DSN = "https://key@example.invalid/1";
const REFERRER = "https://ref.example/page";
const FLUSH_TIMEOUT_MS = 2000;

const sent: Envelope[] = [];

function payloads(...types: string[]): unknown[] {
	return sent.flatMap(([, items]) =>
		items
			.filter(([header]) => types.includes(header.type ?? ""))
			.map(([, payload]) => payload),
	);
}

function theEvent(): SentEvent {
	const events = payloads("event");
	expect(events).toHaveLength(1);
	return events[0] as SentEvent;
}

beforeAll(async () => {
	Object.defineProperty(document, "referrer", {
		value: REFERRER,
		configurable: true,
	});
	Sentry.init({
		...sentryOptions(DSN),
		// The SDK sends a session only when there is a release, so without one the session check would pass on nothing
		release: "test",
		transport: () => ({
			send: async (envelope) => {
				sent.push(envelope as unknown as Envelope);
				return { statusCode: 200 };
			},
			flush: async () => true,
		}),
	});
	// The hint sentry.ts gives an uncaught error it caught before the SDK loaded
	Sentry.captureException(new Error("envelope test"), {
		mechanism: { handled: false, type: "onerror" },
	});
	// false means the SDK was still processing the event, so the checks below would read too early
	expect(await Sentry.flush(FLUSH_TIMEOUT_MS)).toBe(true);
});

afterAll(async () => {
	await Sentry.close();
	Object.defineProperty(document, "referrer", {
		value: "",
		configurable: true,
	});
});

describe("what Sentry sends from the browser", () => {
	it("asks Sentry not to fill in the user's IP address", () => {
		expect(theEvent().sdk?.settings?.infer_ip).toBe("never");
	});

	it("sends no session, even with a release set", () => {
		// Privacy names only error reports; a session would go out on every page load
		expect(payloads("session", "sessions")).toEqual([]);
	});

	it("puts no IP address on anything it sends", () => {
		// Guards SDK updates only; infer_ip above is what stops Sentry filling the address in
		expect(JSON.stringify(sent)).not.toContain("ip_address");
		expect(JSON.stringify(sent)).not.toContain("{{auto}}");
	});

	it("sends only the react and trace contexts, so no language or time zone", () => {
		// A new SDK default context turns this red; Privacy names no language or time zone
		expect(Object.keys(theEvent().contexts ?? {}).sort()).toEqual([
			"react",
			"trace",
		]);
	});

	it("marks an error caught before the SDK loaded as unhandled", () => {
		// Sentry counts unhandled errors apart; the SDK must keep the flag from the hint
		expect(theEvent().exception?.values?.[0]?.mechanism?.handled).toBe(false);
	});

	it("keeps the browser name (User-Agent) in the event", () => {
		const headers = theEvent().request?.headers;
		expect(headers?.["User-Agent"]).toBe(navigator.userAgent);
		// The SDK would also send Referer; scrubEvent drops it, so this guards scrubEvent, not dataCollection
		expect(headers?.Referer).toBeUndefined();
		expect(JSON.stringify(sent)).not.toContain(REFERRER);
	});
});
