import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import {
	Fragment,
	lazy,
	type ReactNode,
	StrictMode,
	Suspense,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	createBrowserRouter,
	Link,
	Navigate,
	Outlet,
	RouterProvider,
} from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { usePageFocus } from "./usePageFocus";

let showLateTitle: () => void = () => {};
let failLatePage: () => void = () => {};
let loadSlowCode: () => void = () => {};

function LatePage() {
	const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
	showLateTitle = () => setState("ready");
	failLatePage = () => setState("failed");
	if (state === "loading") return <p>Loading</p>;
	// Another parent, so React builds a new title, as when an error screen replaces the page
	return state === "ready" ? (
		<Title>Late</Title>
	) : (
		<section>
			<Title>Failed</Title>
		</section>
	);
}

function Title({ children }: { children: ReactNode }) {
	return <h1 tabIndex={-1}>{children}</h1>;
}

function Shell() {
	usePageFocus();
	return (
		<>
			<nav>
				<Link to="/about">Menu: About</Link>
				<Link to="/late">Menu: Late</Link>
				<button type="button">Outside</button>
			</nav>
			<main tabIndex={-1}>
				<Suspense fallback={null}>
					<Outlet />
				</Suspense>
			</main>
		</>
	);
}

/** Its own key per page: like the site's pages, two of them never share an element. */
const feed = (
	<Fragment key="feed">
		<Title>Feed</Title>
		<Link to="/news/1">Story 1</Link>
		<Link to="/news/2">Story 2</Link>
		<Link to="/slow">Slow page</Link>
		<Link to="/?page=2">Same page</Link>
		<Link to="/about">About us</Link>
		<Link to="/about">About us</Link>
	</Fragment>
);

/** A page whose code arrives when the test says so; until then the router keeps the old page. */
function slowPage() {
	return lazy(
		() =>
			new Promise<{ default: () => ReactNode }>((resolve) => {
				loadSlowCode = () => resolve({ default: () => <Title>Slow</Title> });
			}),
	);
}

function open(path: string) {
	const SlowPage = slowPage();
	window.history.replaceState(null, "", path);
	const router = createBrowserRouter([
		{
			element: <Shell />,
			children: [
				{ path: "/", element: feed },
				{
					path: "/news/:id",
					element: (
						<Fragment key="story">
							<Link to="/">Back to feed</Link>
							<Title>Story</Title>
							<Link to="/news/2">Next: Story 2</Link>
						</Fragment>
					),
				},
				{ path: "/about", element: <Title key="about">About</Title> },
				{ path: "/late", element: <LatePage /> },
				{ path: "/slow", element: <SlowPage /> },
				{ path: "/field", element: <FieldPage /> },
				{ path: "/guarded", element: <Navigate to="/about" replace /> },
			],
		},
	]);
	// As in main.tsx: effects run twice on mount
	render(
		<StrictMode>
			<RouterProvider router={router} />
		</StrictMode>,
	);
	return router;
}

function FieldPage() {
	const field = useRef<HTMLInputElement>(null);
	// A tick later, as React Hook Form does
	useEffect(() => {
		const timer = setTimeout(() => field.current?.focus());
		return () => clearTimeout(timer);
	}, []);
	return (
		<>
			<Title>Form</Title>
			<input aria-label="Password" ref={field} />
		</>
	);
}

const title = (name: string) => screen.findByRole("heading", { name });
const link = (name: string) => screen.getByRole("link", { name });

/** As a keyboard user does: focus on the link, then Enter. */
async function follow(name: string) {
	await act(async () => {
		link(name).focus();
		link(name).click();
	});
}

async function go(steps: number) {
	await act(async () => {
		const done = new Promise((resolve) =>
			window.addEventListener("popstate", resolve, { once: true }),
		);
		window.history.go(steps);
		await done;
	});
}

beforeEach(() => {
	vi.spyOn(HTMLElement.prototype, "focus");
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

it("leaves focus alone on the first page", async () => {
	open("/");
	await title("Feed");
	expect(document.body).toHaveFocus();
});

it("a new page gets focus on its title, without scrolling", async () => {
	open("/");
	await follow("Story 1");
	expect(await title("Story")).toHaveFocus();
	expect(HTMLElement.prototype.focus).toHaveBeenLastCalledWith({
		preventScroll: true,
	});
});

it("takes focus from a menu link, which stays on the page", async () => {
	open("/");
	await follow("Menu: About");
	expect(await title("About")).toHaveFocus();
});

it("takes focus from <main> itself, where the skip link puts it", async () => {
	const router = open("/");
	screen.getByRole("main").focus();
	await act(() => router.navigate("/about"));
	expect(await title("About")).toHaveFocus();
});

it("a change of the query alone moves nothing", async () => {
	open("/");
	await follow("Same page");
	expect(window.location.search).toBe("?page=2");
	expect(link("Same page")).toHaveFocus();
});

it("a form that focuses its field keeps focus there", async () => {
	const router = open("/");
	await act(() => router.navigate("/field"));
	await waitFor(() => expect(screen.getByLabelText("Password")).toHaveFocus());
});

it("a redirect counts as a new page", async () => {
	open("/guarded");
	expect(await title("About")).toHaveFocus();
});

it("waits for a title that comes later", async () => {
	open("/");
	await follow("Menu: Late");
	await act(async () => showLateTitle());
	expect(await title("Late")).toHaveFocus();
});

it("a reader who moves focus while the title is on its way keeps it", async () => {
	open("/");
	await follow("Menu: Late");
	const outside = screen.getByRole("button", { name: "Outside" });
	outside.focus();
	await act(async () => showLateTitle());
	await title("Late");
	expect(outside).toHaveFocus();
});

it("a page that is gone before its title came moves nothing afterwards", async () => {
	open("/");
	await follow("Menu: Late");
	cleanup();
	const main = document.createElement("main");
	main.innerHTML = '<h1 tabindex="-1">Another app</h1>';
	document.body.append(main);
	// The observer answers in a microtask
	await act(async () => {});
	expect(document.body).toHaveFocus();
	main.remove();
});

it("a title replaced after it got focus (the page failed to load) passes it on", async () => {
	open("/");
	await follow("Menu: Late");
	await act(async () => showLateTitle());
	const first = await title("Late");
	await act(async () => failLatePage());
	expect(first).not.toBeInTheDocument();
	expect(await title("Failed")).toHaveFocus();
});

it("Back puts focus on the link of the page it came from, without scrolling", async () => {
	open("/");
	await follow("Story 2");
	await go(-1);
	expect(link("Story 2")).toHaveFocus();
	expect(HTMLElement.prototype.focus).toHaveBeenLastCalledWith({
		preventScroll: true,
	});
});

it("Back to a page with no such link puts focus on its title", async () => {
	const router = open("/about");
	await act(() => router.navigate("/news/1"));
	await go(-1);
	expect(await title("About")).toHaveFocus();
});

it("Forward to a page not left by a link goes to its title", async () => {
	open("/");
	await follow("Story 1");
	await go(-1);
	await go(1);
	expect(await title("Story")).toHaveFocus();
});

it("Back after a menu link goes to the title, though the page has a link there too", async () => {
	const router = open("/");
	await follow("Story 1");
	await go(-1);
	expect(link("Story 1")).toHaveFocus();
	await follow("Menu: About");
	await go(-1);
	expect(await title("Feed")).toHaveFocus();
	expect(router.state.location.pathname).toBe("/");
});

it("Back goes to the very link used, when several lead to one page", async () => {
	open("/");
	const second = screen.getAllByRole("link", { name: "About us" })[1];
	await act(async () => {
		second.focus();
		second.click();
	});
	await go(-1);
	expect(screen.getAllByRole("link", { name: "About us" })[1]).toHaveFocus();
});

it("two steps Back go to the link used on that page, not to the page just left", async () => {
	open("/");
	await follow("Story 1");
	await follow("Next: Story 2");
	await go(-2);
	expect(link("Story 1")).toHaveFocus();
});

it("Back goes to the link used after a change of the query on that page", async () => {
	open("/");
	await follow("Same page");
	await follow("Story 2");
	await go(-1);
	expect(link("Story 2")).toHaveFocus();
});

it("Forward goes to the link that page was left by", async () => {
	open("/");
	await follow("Story 1");
	await follow("Next: Story 2");
	await go(-2);
	await go(1);
	expect(link("Next: Story 2")).toHaveFocus();
});

it("a new page forgets the link used on the page it replaced in the history", async () => {
	open("/");
	await follow("Story 1");
	await follow("Next: Story 2");
	await go(-2);
	await follow("Story 2");
	await go(-1);
	await go(1);
	expect(await title("Story")).toHaveFocus();
});

it("a link pressed twice while the page's code loads is still the one Back goes to", async () => {
	open("/");
	await follow("Slow page");
	await follow("Slow page");
	await act(async () => loadSlowCode());
	expect(await title("Slow")).toHaveFocus();
	await go(-2);
	expect(link("Slow page")).toHaveFocus();
});

it("the last of two links pressed on a page is the one Back goes to", async () => {
	open("/");
	await follow("Story 1");
	await go(-1);
	await follow("Slow page");
	// Its code has not arrived: the feed is still open
	await follow("Story 2");
	expect(await title("Story")).toHaveFocus();
	await go(-2);
	expect(link("Story 2")).toHaveFocus();
});
