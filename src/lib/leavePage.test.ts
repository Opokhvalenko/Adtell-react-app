import { afterEach, describe, expect, it, vi } from "vitest";
import {
	forgetServerPageTrip,
	HOP_WINDOW_MS,
	justLeftFor,
	leavePage,
} from "./leavePage";

const replace = vi.fn();

afterEach(() => {
	sessionStorage.clear();
	vi.unstubAllGlobals();
	replace.mockReset();
});

function stubLocation() {
	vi.stubGlobal("location", { ...window.location, replace });
}

describe("leavePage loop guard", () => {
	it("a fresh tab has not left for anything", () => {
		expect(justLeftFor("/create-lineitem")).toBe(false);
	});

	it("remembers the trip, for that path only and only briefly", () => {
		stubLocation();
		leavePage("/create-lineitem", 1_000);

		expect(replace).toHaveBeenCalledWith("/create-lineitem");
		expect(justLeftFor("/create-lineitem", 1_000 + HOP_WINDOW_MS - 1)).toBe(
			true,
		);
		expect(justLeftFor("/create-lineitem", 1_000 + HOP_WINDOW_MS)).toBe(false);
		expect(justLeftFor("/other", 1_001)).toBe(false);
	});

	it("signing out forgets the trip", () => {
		stubLocation();
		leavePage("/create-lineitem", 1_000);
		forgetServerPageTrip();
		expect(justLeftFor("/create-lineitem", 1_001)).toBe(false);
	});

	it("ignores a damaged marker", () => {
		sessionStorage.setItem("adtell_server_page_hop", "{not json");
		expect(justLeftFor("/create-lineitem")).toBe(false);
	});
});
