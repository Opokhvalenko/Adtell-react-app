import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ERROR_SCREEN_TEXT } from "@/components/ErrorScreen";
import { reportError } from "@/reporting/errors";
import { ErrorBoundary } from "./ErrorBoundary";

vi.mock("@/reporting/errors", () => ({
	reportError: vi.fn(),
}));

function ThrowingChild(): never {
	throw new Error("test error");
}

afterEach(() => {
	vi.mocked(reportError).mockClear();
	vi.restoreAllMocks();
	cleanup();
});

describe("ErrorBoundary", () => {
	it("renders children when no error", () => {
		render(
			<ErrorBoundary>
				<div>Hello</div>
			</ErrorBoundary>,
		);
		expect(screen.getByText("Hello")).toBeInTheDocument();
		expect(reportError).not.toHaveBeenCalled();
	});

	it("a render error: reports it once and shows the site's error screen, not the message", () => {
		// React logs a caught render error; keep the test output clean
		vi.spyOn(console, "error").mockImplementation(() => {});

		render(
			<ErrorBoundary>
				<ThrowingChild />
			</ErrorBoundary>,
		);

		expect(
			screen.getByRole("heading", { name: ERROR_SCREEN_TEXT.title }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: ERROR_SCREEN_TEXT.reload }),
		).toHaveAttribute("type", "button");
		expect(screen.queryByText("test error")).toBeNull();
		expect(reportError).toHaveBeenCalledTimes(1);
	});
});
