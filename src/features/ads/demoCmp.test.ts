import { afterEach, describe, expect, it, vi } from "vitest";

type CmpWindow = Window & {
	__tcfapi?: (cmd: string, version: number, cb: unknown) => unknown;
	__uspapi?: (cmd: string, version: number, cb: unknown) => void;
	__gpp?: (cmd: string, cb: unknown) => void;
};

/** The stubs install themselves when the module loads; a fresh module per test. */
async function installStubs(): Promise<CmpWindow> {
	const w: CmpWindow = window;
	w.__tcfapi = undefined;
	w.__uspapi = undefined;
	w.__gpp = undefined;
	vi.resetModules();
	await import("../../../modules/prebid.auction.js");
	return w;
}

const throwing = () => {
	throw new Error("caller bug");
};

describe("demo consent stubs", () => {
	afterEach(() => vi.restoreAllMocks());

	it("a callback that throws does not break the stub for the next caller", async () => {
		const w = await installStubs();

		expect(() => w.__tcfapi?.("getTCData", 2, throwing)).not.toThrow();
		expect(() => w.__uspapi?.("getUSPData", 1, throwing)).not.toThrow();
		expect(() => w.__gpp?.("ping", throwing)).not.toThrow();

		const next = vi.fn();
		w.__tcfapi?.("getTCData", 2, next);
		expect(next).toHaveBeenCalledWith(
			expect.objectContaining({ gdprApplies: false, cmpStatus: "loaded" }),
			true,
		);
	});

	it("answers each API with the documented demo values", async () => {
		const w = await installStubs();
		const usp = vi.fn();
		const gpp = vi.fn();

		w.__uspapi?.("getUSPData", 1, usp);
		w.__gpp?.("getGPPData", gpp);

		expect(usp).toHaveBeenCalledWith({ version: 1, uspString: "1---" }, true);
		expect(gpp).toHaveBeenCalledWith(
			{ gppString: "", applicableSections: [], sections: {} },
			true,
		);
	});
});
