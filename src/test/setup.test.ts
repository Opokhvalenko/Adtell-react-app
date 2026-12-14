import { getConfig } from "@testing-library/react";
import { describe, expect, it } from "vitest";

/** Testing Library's own default for findBy* / waitFor. */
const LIBRARY_DEFAULT_WAIT_MS = 1000;

describe("test setup", () => {
	it("gives findBy / waitFor more time than the library default, but less than the test itself", ({
		task,
	}) => {
		const { asyncUtilTimeout } = getConfig();
		expect(asyncUtilTimeout).toBeGreaterThan(LIBRARY_DEFAULT_WAIT_MS);
		expect(asyncUtilTimeout).toBeLessThan(task.timeout);
	});
});
