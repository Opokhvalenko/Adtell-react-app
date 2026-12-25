import { getConfig } from "@testing-library/react";
import { describe, expect, it } from "vitest";

/** Testing Library's own default for findBy* / waitFor. */
const LIBRARY_DEFAULT_WAIT_MS = 1000;

/**
 * A page test waits for the first render, then for one or two more updates. On a busy machine
 * each wait can take most of its time, so the test must have room for several of them in a row.
 */
const MIN_WAITS_PER_TEST = 3;

describe("test setup", () => {
	it("gives findBy / waitFor more time than the library default, and a test room for several of them", ({
		task,
	}) => {
		const { asyncUtilTimeout } = getConfig();
		expect(asyncUtilTimeout).toBeGreaterThan(LIBRARY_DEFAULT_WAIT_MS);
		expect(task.timeout).toBeGreaterThanOrEqual(
			MIN_WAITS_PER_TEST * asyncUtilTimeout,
		);
	});
});
