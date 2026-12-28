/**
 * House slots: the two ad slots on pages with a form or private numbers. They ask only our own
 * ad server, as a guest, and draw its answer in the same sandboxed frame as the auction, so no
 * partner script and no Prebid download ever reaches these pages. Loaded on demand by the
 * `HouseAd` component.
 */
import {
	AD_DOC_HEAD,
	connectAdFrame,
	createAdFrame,
	hasMarkup,
} from "/modules/adFrame.js";
import { reportWin } from "/modules/adWins.js";
import { fetchDirectSold } from "/modules/ownAdServer.js";

/** @typedef {"shown" | "empty"} HouseAdResult */

/**
 * Asks for one house ad and draws it into `host`.
 * @param {HTMLElement} host the element the frame goes into
 * @param {string} code the slot id: it names the slot in the stats
 * @param {[number, number]} size
 * @param {AbortSignal} signal aborted when the slot leaves the page
 * @returns {Promise<HouseAdResult>} "empty" when there is nothing to show
 */
export async function showHouseAd(host, code, size, signal) {
	// A slot that left while its chunk loaded must not ask: a capped line item would count it
	if (signal.aborted) return "empty";
	// Guest: next to a form a signed-in viewer must see only the operator's own ads
	const winner = await fetchDirectSold(code, size, "omit");
	// Our ad server answers with markup only, never an adUrl
	if (signal.aborted || !hasMarkup(winner)) return "empty";

	const frame = createAdFrame(winner, winner.width, winner.height);
	host.replaceChildren(frame);
	return new Promise((resolve) => {
		connectAdFrame(frame, `${AD_DOC_HEAD}${winner.ad}`, {
			onRendered: () => {
				if (signal.aborted) return resolve("empty");
				reportWin(winner);
				resolve("shown");
			},
			onTimeout: () => {
				frame.remove();
				resolve("empty");
			},
		});
	});
}
