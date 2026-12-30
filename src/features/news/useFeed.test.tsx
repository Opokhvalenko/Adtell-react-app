import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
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
const newClient = () =>
	new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });

function renderFeedHook(
	client = newClient(),
	options?: Parameters<typeof useFeed>[0],
) {
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	return renderHook(() => useFeed(options), { wrapper });
}

beforeEach(() => {
	mockFetch.mockReset();
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => {
	vi.unstubAllGlobals();
	onlineManager.setOnline(true);
});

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

describe("useFeed on a story page (refresh: false)", () => {
	const FEED = { title: "Feed", cursor: null, items: [] };
	/** Loaded in 1970: old for any stale time. */
	function clientWithOldFeed() {
		const client = newClient();
		client.setQueryData(["feed"], FEED, { updatedAt: 1 });
		return client;
	}

	it("loads a feed that is not there yet", async () => {
		answerEveryCall(HTTP_OK, JSON.stringify(FEED));
		const { result } = renderFeedHook(newClient(), { refresh: false });
		await waitFor(() => expect(result.current.isSuccess).toBe(true));
		expect(mockFetch).toHaveBeenCalledTimes(1);
	});

	it("asks again for a feed that never loaded when the network comes back", async () => {
		answerEveryCall(HTTP_SERVER_ERROR, "{}");
		const { result } = renderFeedHook(newClient(), { refresh: false });
		await waitFor(() => expect(result.current.isError).toBe(true));
		answerEveryCall(HTTP_OK, JSON.stringify(FEED));
		act(() => onlineManager.setOnline(false));
		act(() => onlineManager.setOnline(true));
		await waitFor(() => expect(result.current.data).toEqual(FEED));
	});

	it("leaves an old feed as it is, also when the network comes back", async () => {
		answerEveryCall(HTTP_SERVER_ERROR, "{}");
		const { result } = renderFeedHook(clientWithOldFeed(), { refresh: false });
		act(() => onlineManager.setOnline(false));
		// Async: the client asks again only after a tick
		await act(async () => onlineManager.setOnline(true));
		expect(result.current.fetchStatus).toBe("idle");
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it("does not ask again after a refresh that failed in the feed", async () => {
		answerEveryCall(HTTP_SERVER_ERROR, "{}");
		const client = clientWithOldFeed();
		const feed = renderFeedHook(client);
		await waitFor(() => expect(feed.result.current.isError).toBe(true));
		feed.unmount();
		mockFetch.mockClear();

		const { result } = renderFeedHook(client, { refresh: false });
		expect(result.current.fetchStatus).toBe("idle");
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it("drops a refresh the feed had started: its failure does not reach the feed", async () => {
		let answer: (r: Response) => void = () => {};
		mockFetch.mockImplementation(
			() =>
				new Promise<Response>((resolve) => {
					answer = resolve;
				}),
		);
		const client = clientWithOldFeed();
		const feed = renderFeedHook(client);
		await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
		feed.unmount();

		const { result } = renderFeedHook(client, { refresh: false });
		await act(async () =>
			answer(new Response("{}", { status: HTTP_SERVER_ERROR })),
		);
		await waitFor(() => expect(result.current.fetchStatus).toBe("idle"));
		expect(result.current.error).toBeNull();
		expect(result.current.data).toEqual(FEED);
	});
});
