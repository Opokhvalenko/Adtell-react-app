import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button, buttonClasses } from "./Button";

describe("Button", () => {
	it("is medium by default", () => {
		render(<Button>Save</Button>);
		const button = screen.getByRole("button", { name: "Save" });
		expect(button).toHaveClass("h-10", "px-4");
		expect(button).toHaveAttribute("type", "button");
	});

	it("has a toggle look whose pressed and locked states come from ARIA", () => {
		render(
			<Button variant="toggle" aria-pressed>
				Day
			</Button>,
		);
		const button = screen.getByRole("button", { name: "Day" });
		expect(button).toHaveAttribute("aria-pressed", "true");
		expect(button).toHaveClass(
			"border",
			"aria-pressed:border-accent",
			"aria-disabled:cursor-not-allowed",
		);
	});

	it.each([
		{ variant: "secondary", hover: "aria-disabled:hover:bg-surface" },
		{ variant: "primary", hover: "aria-disabled:hover:bg-accent-solid" },
	] as const)(
		"$variant looks disabled when aria-disabled, so a focusable blocked button does not look active",
		({ variant, hover }) => {
			render(
				<Button variant={variant} aria-disabled>
					Chart
				</Button>,
			);
			const button = screen.getByRole("button", { name: "Chart" });
			expect(button).not.toBeDisabled();
			expect(button).toHaveClass("aria-disabled:opacity-50", hover);
		},
	);

	it("has a quiet danger look: red text on the plain button, no solid red fill", () => {
		render(<Button variant="dangerQuiet">Delete ad</Button>);
		const button = screen.getByRole("button", { name: "Delete ad" });
		expect(button).toHaveClass("text-danger", "bg-surface", "border");
		expect(button.className).not.toMatch(/\bbg-red-|\btext-white\b/);
		expect(button).toHaveClass("aria-disabled:opacity-50");
	});

	it("has a small size for toolbars", () => {
		render(<Button size="sm">Chart</Button>);
		const button = screen.getByRole("button", { name: "Chart" });
		expect(button).toHaveClass("h-9", "px-3");
		expect(button).not.toHaveClass("h-10");
	});

	it("uses only the classes of the chosen size", () => {
		render(
			<Button size="icon" aria-label="Copy">
				x
			</Button>,
		);
		const button = screen.getByRole("button", { name: "Copy" });
		expect(button).toHaveClass("size-9");
		expect(button).not.toHaveClass("h-10");
		expect(button).not.toHaveClass("px-4");
	});

	it("gives a link the same look as the button, so a CTA link is never a button in a link", () => {
		render(
			<Button variant="primary" size="sm">
				Go
			</Button>,
		);
		expect(screen.getByRole("button", { name: "Go" }).className).toBe(
			buttonClasses("primary", "sm"),
		);
	});
});
