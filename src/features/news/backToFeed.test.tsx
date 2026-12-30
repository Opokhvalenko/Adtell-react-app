import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { type ComponentType, lazy, Suspense, useState } from "react";
import {
	createBrowserRouter,
	type RouteObject,
	RouterProvider,
} from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedItem } from "@/types/feed";
import { BackLink } from "./ArticleParts";
import { StoryLink } from "./StoryLink";

const story = (id: string): FeedItem => ({
	id,
	title: `Story ${id}`,
	link: `https://news.example/${id}`,
	date: null,
	excerpt: null,
	points: null,
	comments: null,
	discussionUrl: null,
	image: null,
});

let router: ReturnType<typeof createBrowserRouter>;
const path = () => router.state.location.pathname;
/** The router's own name of a history entry: the same one again means «went back to it». */
const entry = () => router.state.location.key;
const back = () => screen.getByRole("link", { name: "Back to feed" });

async function openStory(id: string) {
	fireEvent.click(screen.getByRole("link", { name: `Read more: Story ${id}` }));
	await waitFor(() => expect(path()).toBe(`/news/${id}`));
}

function RedrawnFeed() {
	const [count, setCount] = useState(0);
	return (
		<>
			<button type="button" onClick={() => setCount(count + 1)}>
				Draw again
			</button>
			<StoryLink item={story("a")} />
		</>
	);
}

/** A page whose code arrives only at `load()`; until then the old page stays on screen. */
function latePage(component: ComponentType) {
	let load = () => {};
	const Page = lazy(
		() =>
			new Promise<{ default: ComponentType }>((resolve) => {
				load = () => resolve({ default: component });
			}),
	);
	return { Page, load: () => load() };
}

const ROUTES: RouteObject[] = [
	{ path: "/", element: <StoryLink item={story("a")} /> },
	{
		path: "/news/:id",
		element: (
			<>
				<BackLink />
				<StoryLink item={story("b")} />
			</>
		),
	},
];

/** `state` as the router keeps it in the browser: its entry number and what the link passed. */
function open(
	address: string,
	state: { idx: number; usr?: unknown },
	routes: RouteObject[] = ROUTES,
) {
	window.history.replaceState({ key: "first", ...state }, "", address);
	router = createBrowserRouter(routes);
	render(
		<Suspense>
			<RouterProvider router={router} />
		</Suspense>,
	);
}

beforeEach(() => {
	vi.spyOn(window.history, "go");
});

afterEach(() => {
	router.dispose();
	vi.restoreAllMocks();
});

describe("«Back to feed»", () => {
	it("goes back to the feed's own entry, also from a story opened under another", async () => {
		open("/", { idx: 0 });
		const feed = entry();
		await openStory("a");
		await openStory("b");
		fireEvent.click(back());
		await waitFor(() => expect(path()).toBe("/"));
		expect(entry()).toBe(feed);
	});

	it("the feed opened again over itself: back to the later one", async () => {
		open("/", { idx: 0 });
		const first = entry();
		await act(() => router.navigate("/?again=1"));
		const later = entry();
		expect(later).not.toBe(first);
		await openStory("a");
		fireEvent.click(back());
		await waitFor(() => expect(path()).toBe("/"));
		expect(entry()).toBe(later);
	});

	it("a second press before the browser has gone back does nothing", async () => {
		open("/", { idx: 0 });
		await openStory("a");
		fireEvent.click(back());
		fireEvent.click(back());
		expect(window.history.go).toHaveBeenCalledTimes(1);
		await waitFor(() => expect(path()).toBe("/"));
	});

	it("the feed drawn again while the story's code loads, and the story pressed twice", async () => {
		const storyPage = latePage(BackLink);
		open("/", { idx: 0 }, [
			{ path: "/", element: <RedrawnFeed /> },
			{ path: "/news/:id", element: <storyPage.Page /> },
		]);
		const feed = entry();
		await openStory("a");
		fireEvent.click(screen.getByRole("button", { name: "Draw again" }));
		await openStory("a");
		expect(window.history.state.idx).toBe(2);
		await act(async () => storyPage.load());
		fireEvent.click(back());
		await waitFor(() => expect(path()).toBe("/"));
		expect(entry()).toBe(feed);
	});

	it("works again after Forward pressed while the feed's code was loading", async () => {
		// Its code never comes here, so the story stays on screen
		const feedPage = latePage(RedrawnFeed);
		open("/news/a", { idx: 1, usr: { feedEntry: 0 } }, [
			{ path: "/", element: <feedPage.Page /> },
			{ path: "/news/:id", element: <BackLink /> },
		]);
		// The browser's own history here has no feed before the story, so its moves are played
		const browserMovesTo = (address: string, state: object) =>
			act(async () => {
				window.history.replaceState(state, "", address);
				window.dispatchEvent(new PopStateEvent("popstate"));
			});
		vi.mocked(window.history.go).mockImplementation(() => {});
		fireEvent.click(back());
		await browserMovesTo("/", { key: "feed", idx: 0 });
		fireEvent.click(back());
		expect(window.history.go).toHaveBeenCalledTimes(1);
		await browserMovesTo("/news/a", {
			key: "first",
			idx: 1,
			usr: { feedEntry: 0 },
		});
		fireEvent.click(back());
		expect(window.history.go).toHaveBeenCalledTimes(2);
	});

	it("works again after the browser's Forward", async () => {
		open("/", { idx: 0 });
		const feed = entry();
		await openStory("a");
		fireEvent.click(back());
		await waitFor(() => expect(entry()).toBe(feed));
		await act(() => router.navigate(1));
		await waitFor(() => expect(path()).toBe("/news/a"));
		fireEvent.click(back());
		await waitFor(() => expect(entry()).toBe(feed));
	});

	it("pressed once more while the feed is already opening: stays there", () => {
		open("/news/a", { idx: 2, usr: { feedEntry: 2 } });
		const here = entry();
		const notPrevented = fireEvent.click(back());
		expect(notPrevented).toBe(false);
		expect(window.history.go).not.toHaveBeenCalled();
		expect(entry()).toBe(here);
	});

	it.each([
		["opened by its address", undefined],
		["with something else in the state", { feedEntry: "0" }],
		["with a feed after this entry", { feedEntry: 9 }],
	])("a story %s: a plain link to the feed", async (_name, usr) => {
		open("/news/a", { idx: 1, usr });
		fireEvent.click(back());
		await waitFor(() => expect(path()).toBe("/"));
		expect(window.history.go).not.toHaveBeenCalled();
	});

	it.each(["ctrlKey", "metaKey", "shiftKey", "altKey"])(
		"with %s the browser opens the link itself",
		async (key) => {
			open("/", { idx: 0 });
			await openStory("a");
			let left = false;
			// Seen after the app; then stopped, as jsdom cannot open a page
			const onClick = (event: MouseEvent) => {
				left = !event.defaultPrevented;
				event.preventDefault();
			};
			window.addEventListener("click", onClick, { once: true });
			fireEvent.click(back(), { [key]: true });
			expect(left).toBe(true);
			expect(window.history.go).not.toHaveBeenCalled();
			expect(path()).toBe("/news/a");
		},
	);
});
