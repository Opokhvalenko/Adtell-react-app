import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_HINT_KEY } from "@/lib/sessionHint";
import { useAuth } from "@/store/auth";
import { routes } from "./AppRoutes";

// The route is what is tested here, not the stats page (it has its own tests)
vi.mock("@/features/stats/StatsPage", () => ({
	default: () => <h1>Stats page</h1>,
}));

/** A backend that is still asleep: no request ever answers. */
const sleepingBackend = vi.fn(
	(_input: RequestInfo | URL) => new Promise<Response>(() => {}),
);

function renderAt(path: string) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	);
}

beforeEach(() => {
	sleepingBackend.mockClear();
	vi.stubGlobal("fetch", sleepingBackend);
	localStorage.setItem(SESSION_HINT_KEY, "1");
	useAuth.setState({ isLoggedIn: false, isLoading: true });
});

afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe("app shell while the backend wakes up", () => {
	it("shows the header and the feed's loading state, not a full-page spinner", async () => {
		renderAt("/");

		expect(
			await screen.findByRole("link", { name: /news app/i }),
		).toBeInTheDocument();
		expect(await screen.findByText("Loading news...")).toBeInTheDocument();
		expect(screen.getByTestId("nav-placeholder")).toBeInTheDocument();
	});

	it("a guest (no hint) never calls the auth API", async () => {
		localStorage.clear();
		useAuth.setState({ isLoggedIn: false, isLoading: false });

		renderAt("/");

		expect(await screen.findByText("Loading news...")).toBeInTheDocument();
		const urls = sleepingBackend.mock.calls.map(([url]) => String(url));
		expect(urls.some((u) => u.includes("/auth/"))).toBe(false);
		expect(urls.some((u) => u.includes("/feed"))).toBe(true);
	});

	it("a page that needs a session says it is checking, inside the frame", async () => {
		renderAt("/stats");

		expect(
			await screen.findByRole("link", { name: /news app/i }),
		).toBeInTheDocument();
		expect(screen.getByText("Checking your session...")).toBeInTheDocument();
	});

	it("a signed-in deep link to /stats loads the lazy page", async () => {
		useAuth.setState({ isLoggedIn: true, isLoading: false });

		renderAt("/stats");

		expect(
			await screen.findByRole("heading", { name: "Stats page" }),
		).toBeInTheDocument();
		expect(
			screen.queryByText("Checking your session..."),
		).not.toBeInTheDocument();
	});
});
