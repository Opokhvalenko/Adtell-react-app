import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";
import { useRetryFocus } from "./useRetryFocus";

it("during a retry the error it answers stays known, though the query has dropped it", async () => {
	const failure = new Error("first failure");
	let finish: () => void = () => {};
	const refetch = () =>
		new Promise<void>((resolve) => {
			finish = resolve;
		});
	const failed = { data: undefined, error: failure, isPending: false, refetch };
	const { result, rerender } = renderHook(useRetryFocus, {
		initialProps: failed as Parameters<typeof useRetryFocus>[0],
	});

	act(() => result.current.retry());
	// What TanStack Query does on a refetch with no data
	rerender({ ...failed, error: null, isPending: true });
	expect(result.current).toMatchObject({
		showError: true,
		retrying: true,
		error: failure,
	});

	const second = new Error("second failure");
	rerender({ ...failed, error: second });
	await act(async () => finish());
	expect(result.current).toMatchObject({
		showError: true,
		retrying: false,
		error: second,
	});
});
