import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLD_START_HINT_MS } from "@/config/timing";
import { useSlowPending } from "./useSlowPending";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useSlowPending", () => {
	it("is false before the threshold and true after it", () => {
		const { result } = renderHook(() => useSlowPending(true));
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS - 1));
		expect(result.current).toBe(false);
		act(() => vi.advanceTimersByTime(1));
		expect(result.current).toBe(true);
	});

	it("by default waits 8 s: a slow answer of a few seconds is not a wake-up", () => {
		const { result } = renderHook(() => useSlowPending(true));
		act(() => vi.advanceTimersByTime(7_999));
		expect(result.current).toBe(false);
		act(() => vi.advanceTimersByTime(1));
		expect(result.current).toBe(true);
	});

	it("resets when the request settles and starts over on the next one", () => {
		const { result, rerender } = renderHook(
			({ pending }) => useSlowPending(pending),
			{ initialProps: { pending: true } },
		);
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS));
		expect(result.current).toBe(true);

		rerender({ pending: false });
		expect(result.current).toBe(false);

		rerender({ pending: true });
		expect(result.current).toBe(false);
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS));
		expect(result.current).toBe(true);
	});

	it("never turns true when nothing is pending", () => {
		const { result } = renderHook(() => useSlowPending(false));
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS * 10));
		expect(result.current).toBe(false);
	});
});
