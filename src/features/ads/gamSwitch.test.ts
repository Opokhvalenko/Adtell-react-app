import { afterEach, describe, expect, it, vi } from "vitest";
import { stubSyncAdFrameChannel } from "@/test/adFrame";

/** The Prebid module with the two GAM settings as the build would set them. */
async function loadWithGam(enableGam: boolean, networkCalls: boolean) {
	vi.resetModules();
	vi.doMock("virtual:ads-config", async () => ({
		...(await vi.importActual<object>("@/test/mocks/virtual-ads-config")),
		ENABLE_GAM: enableGam,
		GAM_NETWORK_CALLS: networkCalls,
	}));
	stubSyncAdFrameChannel();
	return import("../../../modules/prebid.auction.js");
}

describe("GAM in the Prebid module", () => {
	afterEach(() => {
		vi.doUnmock("virtual:ads-config");
		vi.unstubAllGlobals();
		Reflect.deleteProperty(window, "googletag");
	});

	it.each([
		{ enableGam: true, networkCalls: true, used: true },
		{ enableGam: true, networkCalls: false, used: false },
		{ enableGam: false, networkCalls: true, used: false },
		{ enableGam: false, networkCalls: false, used: false },
	])(
		"VITE_ENABLE_GAM=$enableGam, VITE_GAM_NETWORK=$networkCalls: unmount queues GPT clean-up = $used",
		async ({ enableGam, networkCalls, used }) => {
			const push = vi.fn();
			Object.assign(window, { googletag: { cmd: { push } } });
			const { unmount } = await loadWithGam(enableGam, networkCalls);

			// unmount queues the stale-slot clean-up for GPT only when the module uses GAM
			unmount("ad-top");

			expect(push).toHaveBeenCalledTimes(used ? 1 : 0);
		},
	);
});
