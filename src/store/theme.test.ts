import { afterEach, describe, expect, it, vi } from "vitest";
import { useThemeStore } from "./theme";

const quotaExceeded = () => {
	throw new DOMException("full", "QuotaExceededError");
};

describe("theme store with storage that fails later", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		document.documentElement.classList.remove("dark");
	});

	it("still switches the theme when saving it throws", () => {
		vi.spyOn(Storage.prototype, "setItem").mockImplementation(quotaExceeded);

		expect(() => useThemeStore.getState().setDark()).not.toThrow();

		expect(useThemeStore.getState().theme).toBe("dark");
		expect(document.documentElement.classList.contains("dark")).toBe(true);
	});
});
