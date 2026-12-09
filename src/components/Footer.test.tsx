import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import Footer, { FOOTER_TEXT } from "./Footer";

describe("Footer", () => {
	it("links to the Advertise page", () => {
		render(
			<MemoryRouter>
				<Footer />
			</MemoryRouter>,
		);
		const nav = screen.getByRole("navigation", { name: FOOTER_TEXT.nav });
		expect(
			within(nav).getByRole("link", { name: FOOTER_TEXT.advertise }),
		).toHaveAttribute("href", "/advertise");
	});
});
