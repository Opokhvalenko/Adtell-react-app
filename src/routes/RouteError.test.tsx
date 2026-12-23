import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ERROR_SCREEN_TEXT } from "@/components/ErrorScreen";
import { reportError } from "@/reporting/errors";
import { RouteError } from "./AppRoutes";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const CHUNK_MESSAGE =
	"Failed to fetch dynamically imported module: https://adtell.test/assets/Feed-abc123.js";

function Boom({ thrown }: { thrown: unknown }): never {
	throw thrown;
}

function renderThrowing(thrown: unknown) {
	const router = createMemoryRouter(
		[
			{
				path: "/",
				element: <Boom thrown={thrown} />,
				errorElement: <RouteError />,
			},
		],
		{ initialEntries: ["/"] },
	);
	return render(<RouterProvider router={router} />);
}

afterEach(() => {
	vi.mocked(reportError).mockClear();
	vi.restoreAllMocks();
});

describe("RouteError", () => {
	it("shows fixed text, never the thrown message, and reports the error", async () => {
		const error = new TypeError(CHUNK_MESSAGE);
		// React logs a caught render error; keep the test output clean
		vi.spyOn(console, "error").mockImplementation(() => {});
		renderThrowing(error);

		expect(
			await screen.findByRole("heading", { name: ERROR_SCREEN_TEXT.title }),
		).toBeTruthy();
		expect(screen.queryByText(/dynamically imported|assets\//)).toBeNull();
		expect(reportError).toHaveBeenCalledWith(error, { where: "route" });
		expect(
			vi.mocked(reportError).mock.calls.filter(([e]) => e === error),
		).toHaveLength(1);
	});

	it.each(["a plain string", null, { message: 42 }])(
		"anything thrown (%j) gets the same fixed text",
		async (thrown) => {
			vi.spyOn(console, "error").mockImplementation(() => {});
			renderThrowing(thrown);
			expect(await screen.findByText(ERROR_SCREEN_TEXT.body)).toBeTruthy();
			expect(screen.queryByText("a plain string")).toBeNull();
		},
	);

	it("«Reload page» reloads", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const reload = vi.fn();
		vi.spyOn(window, "location", "get").mockReturnValue({
			...window.location,
			reload,
		});
		renderThrowing(new Error("boom"));
		fireEvent.click(
			await screen.findByRole("button", { name: ERROR_SCREEN_TEXT.reload }),
		);
		expect(reload).toHaveBeenCalledTimes(1);
	});
});
