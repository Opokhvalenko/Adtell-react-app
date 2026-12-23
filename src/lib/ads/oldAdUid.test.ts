import { afterEach, describe, expect, it } from "vitest";
import { forgetOldAdUid, OLD_AD_UID_KEY } from "./oldAdUid";

describe("forgetOldAdUid", () => {
	afterEach(() => {
		localStorage.clear();
		Reflect.deleteProperty(window, "__ads");
	});

	it("deletes the ad id older builds stored, and keeps the other keys", () => {
		localStorage.setItem(OLD_AD_UID_KEY, "a-random-id");
		localStorage.setItem("theme", "dark");

		forgetOldAdUid();

		expect(localStorage.getItem(OLD_AD_UID_KEY)).toBeNull();
		expect(localStorage.getItem("theme")).toBe("dark");
	});

	it("stores no new id and hands none to the ad code", () => {
		forgetOldAdUid();

		expect(localStorage.length).toBe(0);
		expect(window.__ads?.uid).toBeUndefined();
	});
});
