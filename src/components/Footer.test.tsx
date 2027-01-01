import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { FRONTEND_REPO_URL } from "@/config/links";
import Footer, { FOOTER_TEXT } from "./Footer";

/** The author's profiles as the queue asks for them: literal, so a changed constant fails here. */
const AUTHOR_PROFILES = [
	{ name: "GitHub", href: "https://github.com/Opokhvalenko" },
	{
		name: "LinkedIn",
		href: "https://www.linkedin.com/in/oksana-pokhvalenko-0a4170320",
	},
];

function renderFooter() {
	return render(
		<MemoryRouter>
			<Footer />
		</MemoryRouter>,
	);
}

describe("Footer", () => {
	it("lists the site's pages in the header's order, then Privacy and the code", () => {
		renderFooter();
		const nav = screen.getByRole("navigation", { name: FOOTER_TEXT.nav });
		expect(
			within(nav)
				.getAllByRole("link")
				.map((link) => [link.textContent, link.getAttribute("href")]),
		).toEqual([
			["News", "/"],
			["Ad Demo", "/ads/demo"],
			["Advertise", "/advertise"],
			["About", "/about"],
			["Privacy", "/privacy"],
			["Source code", FRONTEND_REPO_URL],
		]);
	});

	it("names the author", () => {
		renderFooter();
		expect(screen.getByText("Built by Oksana Pokhvalenko")).toBeInTheDocument();
	});

	it.each(AUTHOR_PROFILES)(
		"links the author's $name profile in a new tab",
		({ name, href }) => {
			renderFooter();
			const link = screen.getByRole("link", { name });
			expect(link).toHaveAttribute("href", href);
			expect(link).toHaveAttribute("target", "_blank");
			expect(link.getAttribute("rel")).toContain("noopener");
		},
	);

	it("calls the repository link «Source code», not a second «GitHub»", () => {
		renderFooter();
		expect(screen.getByRole("link", { name: "Source code" })).toHaveAttribute(
			"href",
			FRONTEND_REPO_URL,
		);
	});
});
