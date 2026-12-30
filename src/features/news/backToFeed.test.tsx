import {
	act,
	createEvent,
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

/** Later than any double click after the press before it. */
const LATER_MS = 1000;
/** When the last press was made, on the tests' own clock. */
let pressedAt = 0;

/** A press `after` ms after the last one; `false`: the page has handled it itself. */
function press(target: HTMLElement, after = LATER_MS, keys?: MouseEventInit) {
	pressedAt += after;
	const click = createEvent.click(target, keys);
	Object.defineProperty(click, "timeStamp", { value: pressedAt });
	return fireEvent(target, click);
}

async function openStory(id: string) {
	press(screen.getByRole("link", { name: `Read more: Story ${id}` }));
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
		press(back());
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
		press(back());
		await waitFor(() => expect(path()).toBe("/"));
		expect(entry()).toBe(later);
	});

	it.each([
		["double click", 100],
		["later press, on a busy page", LATER_MS],
	])(
		"a %s before the browser has gone back does nothing",
		async (_name, after) => {
			open("/", { idx: 0 });
			await openStory("a");
			press(back());
			press(back(), after);
			expect(window.history.go).toHaveBeenCalledTimes(1);
			await waitFor(() => expect(path()).toBe("/"));
		},
	);

	it.each([
		["from the feed", { idx: 1, usr: { feedEntry: 0 } }],
		["by its address", { idx: 0 }],
	])(
		"a double click in a story opened %s does not press what comes under the pointer",
		async (_name, state) => {
			open("/news/a", state);
			// No feed before the story in this browser's history, so the way back is played
			vi.mocked(window.history.go).mockImplementation(() => {
				void router.navigate("/", { replace: true });
			});
			press(back());
			await waitFor(() => expect(path()).toBe("/"));
			const link = screen.getByRole("link", { name: "Read more: Story a" });
			expect(press(link, 500)).toBe(false);
			await act(async () => {});
			expect(path()).toBe("/");

			press(link, 1);
			await waitFor(() => expect(path()).toBe("/news/a"));
		},
	);

	it("the feed drawn again while the story's code loads, and the story pressed twice", async () => {
		const storyPage = latePage(BackLink);
		open("/", { idx: 0 }, [
			{ path: "/", element: <RedrawnFeed /> },
			{ path: "/news/:id", element: <storyPage.Page /> },
		]);
		const feed = entry();
		await openStory("a");
		press(screen.getByRole("button", { name: "Draw again" }));
		await openStory("a");
		expect(window.history.state.idx).toBe(2);
		await act(async () => storyPage.load());
		press(back());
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
		press(back());
		await browserMovesTo("/", { key: "feed", idx: 0 });
		press(back());
		expect(window.history.go).toHaveBeenCalledTimes(1);
		await browserMovesTo("/news/a", {
			key: "first",
			idx: 1,
			usr: { feedEntry: 0 },
		});
		press(back());
		expect(window.history.go).toHaveBeenCalledTimes(2);
	});

	it("works again after the browser's Forward", async () => {
		open("/", { idx: 0 });
		const feed = entry();
		await openStory("a");
		press(back());
		await waitFor(() => expect(entry()).toBe(feed));
		await act(() => router.navigate(1));
		await waitFor(() => expect(path()).toBe("/news/a"));
		press(back());
		await waitFor(() => expect(entry()).toBe(feed));
	});

	it("pressed once more while the feed is already opening: stays there", () => {
		open("/news/a", { idx: 2, usr: { feedEntry: 2 } });
		const here = entry();
		const notPrevented = press(back());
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
		press(back());
		await waitFor(() => expect(path()).toBe("/"));
		expect(window.history.go).not.toHaveBeenCalled();
	});

	it.each(["ctrlKey", "metaKey", "shiftKey", "altKey"])(
		"with %s the browser opens the link itself",
		async (key) => {
			open("/", { idx: 0 });
			await openStory("a");
			let left = 0;
			// Seen after the app; then stopped, as jsdom cannot open a page
			const onClick = (event: MouseEvent) => {
				if (!event.defaultPrevented) left++;
				event.preventDefault();
			};
			window.addEventListener("click", onClick);
			press(back(), LATER_MS, { [key]: true });
			press(back(), 100, { [key]: true });
			window.removeEventListener("click", onClick);
			expect(left).toBe(2);
			expect(window.history.go).not.toHaveBeenCalled();
			expect(path()).toBe("/news/a");
		},
	);
});
