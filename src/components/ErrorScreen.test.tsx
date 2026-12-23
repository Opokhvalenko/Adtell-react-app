import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import { ERROR_SCREEN_TEXT, ErrorScreen } from "./ErrorScreen";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

afterEach(() => {
	vi.mocked(reportError).mockClear();
	vi.restoreAllMocks();
});

describe("ErrorScreen", () => {
	it("shows the fixed title and body in the page's main landmark and reports nothing itself", () => {
		render(<ErrorScreen />);

		const main = screen.getByRole("main");
		expect(
			within(main).getByRole("heading", {
				level: 1,
				name: ERROR_SCREEN_TEXT.title,
			}),
		).toBeInTheDocument();
		expect(screen.getByText(ERROR_SCREEN_TEXT.body)).toBeInTheDocument();
		expect(reportError).not.toHaveBeenCalled();
	});

	it("«Reload page» reloads", () => {
		const reload = vi.fn();
		vi.spyOn(window, "location", "get").mockReturnValue({
			...window.location,
			reload,
		});
		render(<ErrorScreen />);

		fireEvent.click(
			screen.getByRole("button", { name: ERROR_SCREEN_TEXT.reload }),
		);

		expect(reload).toHaveBeenCalledTimes(1);
	});
});
