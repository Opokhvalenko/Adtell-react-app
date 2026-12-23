import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFeed } from "./useFeed";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const HTTP_OK = 200;
const HTTP_SERVER_ERROR = 500;

const mockFetch = vi.fn();

/** A new Response on every call: a body can be read only once, and a retry asks again. */
function answerEveryCall(status: number, body: string): void {
	mockFetch.mockImplementation(() =>
		Promise.resolve(
			new Response(body, {
				status,
				headers: { "content-type": "application/json" },
			}),
		),
	);
}

/** The hook's own retry rule runs; only the waits between tries are dropped. */
function renderFeedHook() {
	const client = new QueryClient({
		defaultOptions: { queries: { retryDelay: 0 } },
	});
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	return renderHook(() => useFeed(), { wrapper });
}

beforeEach(() => {
	mockFetch.mockReset();
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("useFeed retries", () => {
	it("asks once for a feed of the wrong shape: a retry gets the same shape", async () => {
		answerEveryCall(HTTP_OK, JSON.stringify({ items: {} }));
		const { result } = renderFeedHook();
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it("still tries a failing server once more", async () => {
		answerEveryCall(HTTP_SERVER_ERROR, "{}");
		const { result } = renderFeedHook();
		await waitFor(() => expect(result.current.isError).toBe(true));
		expect(mockFetch).toHaveBeenCalledTimes(2);
	});
});
