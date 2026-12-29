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

type Query = Parameters<typeof useRetryFocus>[0];
type Shown = { query: Query; key: string };

/** A query with no data whose retries end one by one, in the order they were started. */
function heldQuery() {
	const finish: Array<() => void> = [];
	const failed: Query = {
		data: undefined,
		error: new Error("failure"),
		isPending: false,
		refetch: () => new Promise<void>((resolve) => finish.push(resolve)),
	};
	return {
		finish,
		failed,
		pending: { ...failed, error: null, isPending: true },
	};
}

const renderShown = (initialProps: Shown) =>
	renderHook(({ query, key }: Shown) => useRetryFocus(query, key), {
		initialProps,
	});

it("a retry belongs to its request: another one is not «retrying», and coming back is not stuck", async () => {
	const { finish, failed, pending } = heldQuery();
	const { result, rerender } = renderShown({ query: failed, key: "a" });
	act(() => result.current.retry());
	rerender({ query: pending, key: "a" });
	expect(result.current.retrying).toBe(true);

	rerender({ query: pending, key: "b" });
	expect(result.current).toMatchObject({ showError: false, retrying: false });

	await act(async () => finish[0]());
	rerender({ query: failed, key: "a" });
	expect(result.current).toMatchObject({ showError: true, retrying: false });
});

it("the end of an earlier request's retry neither ends the later one nor takes focus", async () => {
	const { finish, failed, pending } = heldQuery();
	const { result, rerender } = renderShown({ query: failed, key: "a" });
	const title = document.createElement("h1");
	title.tabIndex = -1;
	document.body.append(title);
	result.current.titleRef.current = title;
	act(() => result.current.retry());
	rerender({ query: failed, key: "b" });
	act(() => result.current.retry());
	rerender({ query: pending, key: "b" });

	await act(async () => finish[0]());
	expect(result.current.retrying).toBe(true);
	expect(title).not.toHaveFocus();

	await act(async () => finish[1]());
	expect(result.current.retrying).toBe(false);
	expect(title).toHaveFocus();
	title.remove();
});
