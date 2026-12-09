import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type InitialEntry, MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_ERROR_TEXT } from "@/lib/auth";
import { LOGIN_TEXT } from "./AuthForm";
import LoginForm from "./LoginForm";

const mockHydrate = vi.fn();
vi.mock("@/store/auth", () => ({
	useAuth: () => ({ hydrate: mockHydrate, isLoading: false }),
}));

const mockFetch = vi.fn();
const reply = (status: number, body: unknown) =>
	Promise.resolve(
		new Response(JSON.stringify(body), {
			status,
			headers: { "content-type": "application/json" },
		}),
	);

beforeEach(() => {
	mockFetch.mockReset();
	mockHydrate.mockReset();
	mockHydrate.mockResolvedValue(true);
	vi.stubGlobal("fetch", mockFetch);
});
afterEach(() => vi.unstubAllGlobals());

function renderLogin(entry: InitialEntry = "/login") {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
		},
	});

	return render(
		<QueryClientProvider client={queryClient}>
			<MemoryRouter initialEntries={[entry]}>
				<LoginForm />
			</MemoryRouter>
		</QueryClientProvider>,
	);
}

describe("LoginForm Component", () => {
	it("says Sign in on the rendered page, never Login", () => {
		renderLogin();
		expect(document.body.textContent).not.toMatch(/\blog ?in\b/i);
		expect(screen.getByRole("link", { name: "Sign up" })).toBeInTheDocument();
	});

	it("renders login form", () => {
		renderLogin();

		expect(
			screen.getByRole("heading", { name: LOGIN_TEXT.title }),
		).toBeInTheDocument();
		expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
		expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: LOGIN_TEXT.submit }),
		).toBeInTheDocument();

		expect(screen.getAllByDisplayValue("")).toHaveLength(2);
	});

	it("shows validation errors for empty fields", async () => {
		renderLogin();

		fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.submit }));

		await waitFor(() => {
			expect(screen.getByText(/enter a valid email/i)).toBeInTheDocument();
			expect(
				screen.getByText(/password must be at least 8 characters/i),
			).toBeInTheDocument();
		});
	});

	it("shows validation error for invalid email", async () => {
		renderLogin();

		const emailInput = screen.getByRole("textbox", { name: /email/i });
		fireEvent.change(emailInput, { target: { value: "invalid-email" } });

		fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.submit }));

		await waitFor(() => {
			expect(screen.getByText(/enter a valid email/i)).toBeInTheDocument();
		});
	});

	it("the demo button signs in without a password and opens the app", async () => {
		mockFetch.mockReturnValueOnce(
			reply(200, { id: "1", email: "demo@example.com" }),
		);
		renderLogin();
		fireEvent.click(screen.getByRole("button", { name: /try the demo/i }));

		// The form only refreshes the session; the route sends the user on (AppRoutes tests)
		await waitFor(() => expect(mockHydrate).toHaveBeenCalled());
		const [url, init] = mockFetch.mock.calls[0];
		expect(url).toBe("/api/auth/demo");
		expect(init.method).toBe("POST");
		// JSON, never a body a cross-site form could send: the server requires it
		expect(init.headers).toEqual({ "Content-Type": "application/json" });
		expect(init.body).toBe("{}");
		expect(mockHydrate).toHaveBeenCalled();
	});

	it("a demo that is not configured says so", async () => {
		mockFetch.mockReturnValueOnce(reply(404, { error: "Not Found" }));
		renderLogin();
		fireEvent.click(screen.getByRole("button", { name: /try the demo/i }));

		// Announced to screen readers, not only shown
		expect(await screen.findByRole("alert")).toHaveTextContent(
			AUTH_ERROR_TEXT.demoUnavailable,
		);
		expect(mockHydrate).not.toHaveBeenCalled();
	});

	it.each([
		[401, AUTH_ERROR_TEXT.credentials],
		[429, AUTH_ERROR_TEXT.busy],
	])("a login answered %i shows its own message", async (status, text) => {
		mockFetch.mockReturnValueOnce(
			reply(status, { error: "server text", statusCode: status }),
		);
		renderLogin();
		fireEvent.change(screen.getByRole("textbox", { name: /email/i }), {
			target: { value: "user@example.com" },
		});
		fireEvent.change(screen.getByLabelText(/password/i), {
			target: { value: "password-123" },
		});
		fireEvent.click(screen.getByRole("button", { name: LOGIN_TEXT.submit }));

		expect(await screen.findByText(text)).toBeInTheDocument();
		expect(screen.queryByText("server text")).toBeNull();
	});

	it("explains the detour only when a page is waiting", () => {
		renderLogin({
			pathname: "/login",
			state: { from: { pathname: "/stats" } },
		});
		expect(screen.getByText(LOGIN_TEXT.continueNotice)).toBeInTheDocument();
	});

	it("shows no detour notice on a plain visit", () => {
		renderLogin();
		expect(screen.queryByText(LOGIN_TEXT.continueNotice)).toBeNull();
	});

	it("says so when the server does not confirm the new session", async () => {
		mockHydrate.mockResolvedValue(false);
		mockFetch.mockReturnValueOnce(reply(200, { id: "1" }));
		renderLogin();
		fireEvent.click(screen.getByRole("button", { name: /try the demo/i }));

		expect(
			await screen.findByText(AUTH_ERROR_TEXT.sessionUnconfirmed),
		).toBeInTheDocument();
	});
});
