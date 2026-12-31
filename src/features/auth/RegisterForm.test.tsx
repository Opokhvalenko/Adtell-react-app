import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NAV_TEXT } from "@/components/nav/navText";
import { AUTH_ERROR_TEXT, AuthRequestError } from "@/lib/auth";
import { focusTick } from "@/test/focusTick";
import { AUTH_FIELD_TEXT, LOGIN_TEXT, REGISTER_TEXT } from "./AuthForm";
import LoginForm from "./LoginForm";
import RegisterForm from "./RegisterForm";
import { PASSWORD_MIN } from "./schemas";

const mockRegister = vi.fn();
const mockDemo = vi.fn();
const mockHydrate = vi.fn();
vi.mock("@/lib/auth", async () => ({
	...(await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth")),
	apiRegister: (...args: unknown[]) => mockRegister(...args),
	apiDemoLogin: () => mockDemo(),
}));

vi.mock("@/store/auth", () => ({
	useAuth: () => ({ hydrate: mockHydrate, showDemoNotice: () => {} }),
}));

/** The current address, so a test can see where a link went. */
function WhereAmI() {
	const { pathname, search } = useLocation();
	return <output aria-label="location">{pathname + search}</output>;
}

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
	fireEvent.change(passwordInput("Confirm password"), {
		target: { value: password },
	});
}

/** The field itself: its «Show password» button also has «password» in its name. */
function passwordInput(label: string): HTMLInputElement {
	return screen.getByLabelText(label, { selector: "input" });
}

beforeEach(() => {
	mockRegister.mockReset();
	mockDemo.mockReset();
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
		expect(passwordInput("Confirm password")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: /create account/i }),
		).toBeInTheDocument();
	});

	it("says the password length under the field and links it to the field", () => {
		renderRegister();

		const hint = `At least ${PASSWORD_MIN} characters.`;
		expect(screen.getByText(hint)).toBeInTheDocument();
		expect(passwordInput("Password")).toHaveAccessibleDescription(hint);
		expect(passwordInput("Confirm password")).not.toHaveAccessibleDescription();
	});

	it("a too-short password: the error replaces the hint, no field points at a missing id", async () => {
		renderRegister();
		fillForm("john@example.com", "short");

		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		const field = passwordInput("Password");
		await waitFor(() => expect(field).toHaveAttribute("aria-invalid", "true"));
		expect(
			screen.queryByText(`At least ${PASSWORD_MIN} characters.`),
		).not.toBeInTheDocument();
		const fields = [
			screen.getByRole("textbox", { name: /email/i }),
			field,
			passwordInput("Confirm password"),
		];
		for (const input of fields) {
			const ids = input.getAttribute("aria-describedby")?.split(" ") ?? [];
			for (const id of ids) expect(document.getElementById(id)).not.toBeNull();
		}
		expect(field).toHaveAccessibleDescription(/at least/i);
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

	describe("Sign in from «already registered»", () => {
		/** Both auth pages, so the link can be followed. */
		function renderAuthPages(entry = "/register") {
			return render(
				<MemoryRouter initialEntries={[entry]}>
					<Routes>
						<Route path="/register" element={<RegisterForm />} />
						<Route path="/login" element={<LoginForm />} />
					</Routes>
					<WhereAmI />
				</MemoryRouter>,
			);
		}

		const alertSignIn = async () =>
			within(await screen.findByRole("alert")).getByRole("link", {
				name: NAV_TEXT.signIn,
			});

		it("opens Sign in with the email filled in and Password focused, keeping ?next=", async () => {
			mockRegister.mockRejectedValue(new AuthRequestError(409));
			renderAuthPages("/register?next=%2Fstats");
			fillForm("  taken@example.com ");
			fireEvent.click(screen.getByRole("button", { name: /create account/i }));

			fireEvent.click(await alertSignIn());

			expect(screen.getByLabelText("location")).toHaveTextContent(
				"/login?next=%2Fstats",
			);
			expect(screen.getByLabelText(/email/i)).toHaveValue("taken@example.com");
			await waitFor(() => expect(passwordInput("Password")).toHaveFocus());
		});

		it("carries the email the error is about, not one typed after it", async () => {
			mockRegister.mockRejectedValue(new AuthRequestError(409));
			renderAuthPages();
			fillForm("a@example.com");
			fireEvent.click(screen.getByRole("button", { name: /create account/i }));
			const link = await alertSignIn();
			fireEvent.change(screen.getByLabelText(/email/i), {
				target: { value: "b@example.com" },
			});

			fireEvent.click(link);

			expect(screen.getByLabelText(/email/i)).toHaveValue("a@example.com");
		});

		it("a second «already registered» carries the new email", async () => {
			mockRegister.mockRejectedValue(new AuthRequestError(409));
			renderAuthPages();
			fillForm("a@example.com");
			fireEvent.click(screen.getByRole("button", { name: /create account/i }));
			await alertSignIn();
			fireEvent.change(screen.getByLabelText(/email/i), {
				target: { value: "b@example.com" },
			});
			// The second answer waits until the first alert is gone, so the link clicked is the new one
			let rejectSecond: (reason: unknown) => void = () => {};
			mockRegister.mockImplementationOnce(
				() =>
					new Promise((_, reject) => {
						rejectSecond = reject;
					}),
			);
			fireEvent.click(screen.getByRole("button", { name: /create account/i }));
			await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
			rejectSecond(new AuthRequestError(409));

			fireEvent.click(await alertSignIn());

			expect(screen.getByLabelText(/email/i)).toHaveValue("b@example.com");
		});

		it("the footer Sign in carries no email", async () => {
			renderAuthPages();
			fireEvent.change(screen.getByLabelText(/email/i), {
				target: { value: "a@example.com" },
			});
			fireEvent.click(screen.getByRole("link", { name: NAV_TEXT.signIn }));

			expect(screen.getByLabelText(/email/i)).toHaveValue("");
			await focusTick();
			expect(passwordInput("Password")).not.toHaveFocus();
		});

		it("forgets the email once the visitor switches pages again", async () => {
			mockRegister.mockRejectedValue(new AuthRequestError(409));
			renderAuthPages();
			fillForm("a@example.com");
			fireEvent.click(screen.getByRole("button", { name: /create account/i }));
			fireEvent.click(await alertSignIn());
			expect(screen.getByLabelText(/email/i)).toHaveValue("a@example.com");

			fireEvent.click(screen.getByRole("link", { name: NAV_TEXT.signUp }));
			fireEvent.click(screen.getByRole("link", { name: NAV_TEXT.signIn }));

			expect(screen.getByLabelText(/email/i)).toHaveValue("");
		});
	});
});

describe("RegisterForm demo account", () => {
	const demoButton = () =>
		screen.getByRole("button", { name: LOGIN_TEXT.demo });

	it("offers the demo like Sign in does: no password, session refreshed", async () => {
		mockDemo.mockResolvedValue({ id: "1", email: "demo@example.com" });
		mockHydrate.mockResolvedValue(true);
		renderRegister();

		fireEvent.click(demoButton());

		await waitFor(() => expect(mockHydrate).toHaveBeenCalledTimes(1));
		expect(mockDemo).toHaveBeenCalledTimes(1);
		expect(mockRegister).not.toHaveBeenCalled();
		expect(screen.queryByRole("alert")).toBeNull();
	});

	it.each([
		[404, AUTH_ERROR_TEXT.demoUnavailable],
		[429, AUTH_ERROR_TEXT.busy],
	])("a %i shows its message in the form", async (status, text) => {
		mockDemo.mockRejectedValue(new AuthRequestError(status));
		renderRegister();

		fireEvent.click(demoButton());

		expect(await screen.findByText(text)).toBeInTheDocument();
		expect(demoButton()).toBeEnabled();
	});

	it("while the demo runs, neither button can be pressed", async () => {
		mockDemo.mockReturnValue(new Promise(() => {}));
		renderRegister();

		fireEvent.click(demoButton());

		await waitFor(() => expect(demoButton()).toBeDisabled());
		expect(
			screen.getByRole("button", { name: AUTH_FIELD_TEXT.pending }),
		).toBeDisabled();
	});

	it("a new submit clears the demo's message", async () => {
		mockDemo.mockRejectedValue(new AuthRequestError(404));
		mockRegister.mockReturnValue(new Promise(() => {}));
		renderRegister();
		fireEvent.click(demoButton());
		await screen.findByText(AUTH_ERROR_TEXT.demoUnavailable);

		fillForm();
		fireEvent.click(screen.getByRole("button", { name: /create account/i }));

		await waitFor(() =>
			expect(
				screen.queryByText(AUTH_ERROR_TEXT.demoUnavailable),
			).not.toBeInTheDocument(),
		);
	});
});
