import { afterEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));
vi.mock("virtual:ads-module", () => ({
	initAds: () => Promise.reject(new Error("prebid failed to load")),
}));

describe("ensureAdsModule", () => {
	afterEach(() => {
		window.__ads = undefined;
		vi.mocked(reportError).mockClear();
	});

	it("reports a module that fails to start and still gives the page an empty registry", async () => {
		window.__ads = undefined;
		const { ensureAdsModule } = await import("./window");

		const mod = await ensureAdsModule();

		expect(mod).toEqual({ registry: {} });
		expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
			where: "ads:load",
		});
	});
});
