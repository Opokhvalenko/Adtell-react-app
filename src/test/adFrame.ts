import { vi } from "vitest";
import {
	AD_FRAME_MESSAGE,
	AD_FRAME_SRC,
} from "../../modules/prebid.auction.js";

type Listener = ((event: { data: unknown }) => void) | null;

/** A port that delivers at once: jsdom has no real frames, and fake timers would hold Node's ports. */
class SyncPort {
	other: SyncPort | null = null;
	onmessage: Listener = null;
	closed = false;
	postMessage(data: unknown): void {
		const target = this.other;
		if (this.closed || !target || target.closed) return;
		target.onmessage?.({ data });
	}
	close(): void {
		this.closed = true;
	}
}

class SyncMessageChannel {
	port1 = new SyncPort();
	port2 = new SyncPort();
	constructor() {
		this.port1.other = this.port2;
		this.port2.other = this.port1;
	}
}

/** Ad frames already played (each answers once, as ad-frame.html does) and what they got. */
const played = new WeakMap<HTMLIFrameElement, string | undefined>();

/** The document a played frame received through its port. */
export function creativeIn(
	frame: HTMLIFrameElement | null,
): string | undefined {
	return frame ? played.get(frame) : undefined;
}

/** Must run before the module renders a frame: the frame's channel is made at render time. */
export function stubSyncAdFrameChannel(): void {
	vi.stubGlobal("MessageChannel", SyncMessageChannel);
}

/** `rendered` answers at once; `silent` never answers; `held` answers when the returned callback runs. */
export type AdFrameAnswer = "rendered" | "silent" | "held";

/**
 * Plays `public/ad-frame.html` for every markup frame now on the page: it loads, takes the
 * creative through the port and answers as `answer` says. Returns the documents the frames
 * received. jsdom never loads a frame, so nothing happens without this.
 */
export function playAdFrames(answer: AdFrameAnswer = "rendered"): {
	received: string[];
	answerLater: Array<() => void>;
} {
	const received: string[] = [];
	const answerLater: Array<() => void> = [];
	const frames = document.querySelectorAll<HTMLIFrameElement>(
		`iframe[src="${AD_FRAME_SRC}"]`,
	);
	for (const frame of frames) {
		if (played.has(frame)) continue;
		played.set(frame, undefined);
		Object.defineProperty(frame, "contentWindow", {
			configurable: true,
			value: {
				postMessage: (data: unknown, _origin: string, transfer?: unknown[]) => {
					const port = transfer?.[0];
					if (data !== AD_FRAME_MESSAGE.connect || !(port instanceof SyncPort))
						return;
					port.onmessage = (event) => {
						port.onmessage = null;
						const doc = String(event.data);
						played.set(frame, doc);
						received.push(doc);
						if (answer === "rendered") {
							port.postMessage(AD_FRAME_MESSAGE.rendered);
							port.close();
						} else if (answer === "held") {
							answerLater.push(() =>
								port.postMessage(AD_FRAME_MESSAGE.rendered),
							);
						}
					};
				},
			},
		});
		frame.dispatchEvent(new Event("load"));
	}
	return { received, answerLater };
}
