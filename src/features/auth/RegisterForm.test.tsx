import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NAV_TEXT } from "@/components/nav/navText";
import { AUTH_ERROR_TEXT, AuthRequestError } from "@/lib/auth";
import { REGISTER_TEXT } from "./AuthForm";
import RegisterForm from "./RegisterForm";

const mockRegister = vi.fn();
const mockHydrate = vi.fn();
vi.mock("@/lib/auth", async () => ({
	...(await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth")),
	apiRegister: (...args: unknown[]) => mockRegister(...args),
}));

vi.mock("@/store/auth", () => ({
	useAuth: () => ({ hydrate: mockHydrate }),
}));

function renderRegister(entry = "/register") {
	return render(
		<MemoryRouter initialEntries={[entry]}>
			<RegisterForm />
		</MemoryRouter>,
	);
}

function fillForm(email = "john@example.com", password = "secret123") {
	fireEvent.change(screen.getByLabelText(/email/i), {
		target: { value: email },
	});

	fireEvent.change(passwordInput("Password"), { target: { value: password } });
	fireEvent.change(passwordInput("Confirm Password"), {
		target: { value: password },
	});
}

/** The field itself: its «Show password» button also has «password» in its name. */
function passwordInput(label: string): HTMLInputElement {
	return screen.getByLabelText(label, { selector: "input" });
}

beforeEach(() => {
	mockRegister.mockReset();
	mockHydrate.mockReset();
});

afterEach(cleanup);

describe("RegisterForm integration", () => {
	it("renders all form fields", () => {
		renderRegister();

		expect(
			screen.getByRole("heading", { name: /sign up/i }),
		).toBeInTheDocument();
		expect(screen.queryByLabelText(/^name$/i)).not.toBeInTheDocument();
		expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
		expect(passwordInput("Password")).toBeInTheDocument();
		expect(passwordInput("Confirm Password")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /create account/i }),
		).toBeInTheDocument();
	});

	it("shows validation errors for empty submit", async () => {
		renderRegister();

		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		await waitFor(() => {
			expect(screen.getByText(/enter a valid email/i)).toBeInTheDocument();
		});
	});

	it("calls register → hydrate on success (no second login)", async () => {
		mockRegister.mockResolvedValue({});
		mockHydrate.mockResolvedValue(true);

		renderRegister();
		fillForm();
		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		await waitFor(() => {
			expect(mockRegister).toHaveBeenCalledWith(
				"john@example.com",
				"secret123",
			);
		});

		await waitFor(() => {
			expect(mockHydrate).toHaveBeenCalled();
		});
	});

	it("an email that is already registered gets its own message", async () => {
		mockRegister.mockRejectedValue(new AuthRequestError(409));

		renderRegister();
		fillForm();
		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent(AUTH_ERROR_TEXT.taken);
		expect(mockHydrate).not.toHaveBeenCalled();
	});

	it("offers Sign in in the «already registered» error, keeping ?next=", async () => {
		mockRegister.mockRejectedValue(new AuthRequestError(409));
		renderRegister("/register?next=%2Fstats");
		fillForm();
		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		const alert = await screen.findByRole("alert");
		expect(
			within(alert).getByRole("link", { name: NAV_TEXT.signIn }),
		).toHaveAttribute("href", "/login?next=%2Fstats");
	});

	it.each([
		[429, AUTH_ERROR_TEXT.busy],
		[500, AUTH_ERROR_TEXT.failed],
	])("has no Sign in link in the %i error", async (status, text) => {
		mockRegister.mockRejectedValue(new AuthRequestError(status));
		renderRegister();
		fillForm();
		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		const alert = await screen.findByRole("alert");
		expect(alert).toHaveTextContent(text);
		expect(within(alert).queryByRole("link")).toBeNull();
	});

	it("links to Sign in under the form, keeping ?next=", () => {
		renderRegister("/register?next=%2Fstats");
		const form = screen
			.getByRole("button", { name: /create account/i })
			.closest("form");
		if (!form) throw new Error("no form");
		expect(within(form).getByText(REGISTER_TEXT.haveAccount)).toBeVisible();
		expect(
			within(form).getByRole("link", { name: NAV_TEXT.signIn }),
		).toHaveAttribute("href", "/login?next=%2Fstats");
	});

	it("trims email before sending", async () => {
		mockRegister.mockResolvedValue({});
		mockHydrate.mockResolvedValue(true);

		renderRegister();
		fillForm("  john@example.com  ", "secret123");
		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		await waitFor(() => {
			expect(mockRegister).toHaveBeenCalledWith(
				"john@example.com",
				"secret123",
			);
		});
	});

	it("an account whose session is not confirmed gets a message, not silence", async () => {
		mockRegister.mockResolvedValue({});
		mockHydrate.mockResolvedValue(false);

		renderRegister();
		fillForm();
		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		expect(
			await screen.findByText(AUTH_ERROR_TEXT.sessionUnconfirmed),
		).toBeInTheDocument();
	});
});
