import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchFeed } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("fetchFeed", () => {
	it("dates a story by when it was published, and reads HN stats from its content", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(() =>
				Promise.resolve(
					new Response(
						JSON.stringify({
							items: [
								{
									id: "1",
									title: "T",
									link: "https://a.dev/1",
									createdAt: "2025-10-05T20:04:34Z",
									pubDate: "2025-10-05T18:38:40Z",
									content: "<p>Points: 40</p><p># Comments: 3</p>",
								},
								{
									id: "2",
									title: "U",
									link: "https://b.dev/2",
									createdAt: "2025-10-05T20:00:00Z",
								},
							],
						}),
						{ status: 200, headers: { "content-type": "application/json" } },
					),
				),
			),
		);

		const { items } = await fetchFeed();
		expect(items[0]).toMatchObject({
			date: "2025-10-05T18:38:40Z",
			points: 40,
			comments: 3,
			excerpt: null,
		});
		// No pubDate: falls back to when the server saved it
		expect(items[1].date).toBe("2025-10-05T20:00:00Z");
	});
});
