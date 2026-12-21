import { render, screen } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { BRAND_NAME, Logo } from "./Logo";

/** The logo as the header uses it: the whole of the home link. */
function renderHomeLink(): HTMLElement {
	render(
		<MemoryRouter>
			<Link to="/">
				<Logo />
			</Link>
		</MemoryRouter>,
	);
	return screen.getByRole("link", { name: BRAND_NAME });
}

describe("Logo", () => {
	it("draws the brand mark as one SVG, not as a typed letter", () => {
		const link = renderHomeLink();
		expect(link.querySelectorAll("svg")).toHaveLength(1);
		expect(link.textContent).toBe(BRAND_NAME);
	});

	it("takes the mark's colour and size from the classes, not from the file", () => {
		const svg = renderHomeLink().querySelector("svg");
		expect(svg).not.toBeNull();
		expect(svg?.getAttribute("stroke")).toBe("currentColor");
		expect(svg?.hasAttribute("width")).toBe(false);
		expect(svg?.hasAttribute("height")).toBe(false);
	});

	it("keeps the mark decorative: the link is named by the brand name only", () => {
		const link = renderHomeLink();
		const svg = link.querySelector("svg");
		expect(svg).not.toBeNull();
		// The square must hide the mark: the svg is `aria-hidden` itself, so look from its parent
		expect(svg?.parentElement?.closest('[aria-hidden="true"]')).not.toBeNull();
		expect(link).toHaveAccessibleName(BRAND_NAME);
	});
});
