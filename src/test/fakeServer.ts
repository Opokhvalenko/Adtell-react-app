import { act, waitFor } from "@testing-library/react";
import { expect, type Mock, vi } from "vitest";

export function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { "content-type": "application/json" },
	});
}

type Request = {
	method: string;
	url: string;
	body: unknown;
	resolve: (res: Response) => void;
};

export type FakeServer = {
	fetch: Mock<typeof fetch>;
	/** Requests sent with this method to this url, oldest first. */
	sent: (method: string, url: string) => Request[];
	/** Waits for the request (mutations send it a few microtasks later), then answers the latest. */
	answer: (method: string, url: string, res: Response) => Promise<void>;
	/** Exactly one such request, and no second one right after. */
	expectSentOnce: (method: string, url: string) => Promise<void>;
	reset: () => void;
};

/**
 * A `fetch` stand-in where every request waits until the test answers it, so pending states
 * (buttons, skeletons, dialogs) can be checked before the answer arrives.
 */
export function createFakeServer(): FakeServer {
	const requests: Request[] = [];
	const fetchMock = vi.fn<typeof fetch>((input, init) => {
		let resolve: (res: Response) => void = () => {};
		const promise = new Promise<Response>((r) => {
			resolve = r;
		});
		const raw = init?.body;
		requests.push({
			method: init?.method ?? "GET",
			url: String(input),
			body: typeof raw === "string" ? JSON.parse(raw) : undefined,
			resolve,
		});
		return promise;
	});

	const sent = (method: string, url: string) =>
		requests.filter((r) => r.method === method && r.url === url);

	return {
		fetch: fetchMock,
		sent,
		answer: async (method, url, res) => {
			const open = await waitFor(() => {
				const last = sent(method, url).at(-1);
				if (!last) throw new Error(`no ${method} ${url}`);
				return last;
			});
			await act(async () => open.resolve(res));
		},
		expectSentOnce: async (method, url) => {
			await waitFor(() => expect(sent(method, url)).toHaveLength(1));
			await act(async () => {});
			expect(sent(method, url)).toHaveLength(1);
		},
		reset: () => {
			requests.length = 0;
			fetchMock.mockClear();
		},
	};
}
