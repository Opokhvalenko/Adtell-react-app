import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubBoxWidths } from "@/test/boxWidths";
import { ARTICLE_TEXT } from "./articleText";
import { renderSafeHtml } from "./renderSafeHtml";

const SRC = "https://cdn.test/p.png";
const SHOWN_WIDTH = 343;
const IMG = `<img src="${SRC}" alt="A chart">`;

/** jsdom loads nothing: the picture's own width, and the width it is shown at. */
function renderPicture(html: string, naturalWidth: number) {
	const boxes = stubBoxWidths(SHOWN_WIDTH);
	const natural = vi
		.spyOn(HTMLImageElement.prototype, "naturalWidth", "get")
		.mockReturnValue(naturalWidth);
	const { container } = render(<div>{renderSafeHtml(html)}</div>);
	return { boxes, natural, container };
}

const mark = (container: HTMLElement) => container.querySelector("svg");

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe("a picture of a story", () => {
	it("shown smaller than it is: opens at full size in a new tab, with a mark", () => {
		const { container } = renderPicture(IMG, 3000);
		const link = screen.getByRole("link", {
			name: `A chart ${ARTICLE_TEXT.fullPicture}`,
		});
		expect(link).toHaveAttribute("href", SRC);
		expect(link).toHaveAttribute("target", "_blank");
		expect(link).toHaveAttribute("rel", "noopener noreferrer");
		expect(mark(container)).not.toBeNull();
	});

	it("without a text of its own the link still has a name", () => {
		renderPicture(`<img src="${SRC}">`, 3000);
		expect(
			screen.getByRole("link", { name: ARTICLE_TEXT.fullPicture }),
		).toBeInTheDocument();
	});

	it.each([
		["as big as it is", SHOWN_WIDTH],
		["small, an icon", 24],
		["broken or not loaded yet", 0],
	])("%s: no link, no mark, no Tab stop", (_name, naturalWidth) => {
		const { container } = renderPicture(IMG, naturalWidth);
		expect(screen.queryByRole("link")).toBeNull();
		expect(container.querySelector("[href], [tabindex]")).toBeNull();
		expect(mark(container)).toBeNull();
	});

	it("is measured again when it loads, and stays the same element", () => {
		const { container, natural } = renderPicture(IMG, 0);
		const img = container.querySelector("img");
		if (!img) throw new Error("no img");
		natural.mockReturnValue(3000);
		fireEvent.load(img);
		expect(screen.getByRole("link")).toHaveAttribute("href", SRC);
		// Another element would load the picture a second time
		expect(container.querySelector("img")).toBe(img);
	});

	it("loses the link when the screen gets wide enough", () => {
		const { boxes, natural } = renderPicture(IMG, 3000);
		natural.mockReturnValue(SHOWN_WIDTH);
		boxes.resize(SHOWN_WIDTH, "img");
		expect(screen.queryByRole("link")).toBeNull();
	});

	it("inside the site's own link stays that link", () => {
		const { container } = renderPicture(
			`<a href="https://news.test/full"><b>${IMG}</b></a>`,
			3000,
		);
		expect(screen.getByRole("link", { name: "A chart" })).toHaveAttribute(
			"href",
			"https://news.test/full",
		);
		expect(container.querySelectorAll("a")).toHaveLength(1);
		expect(mark(container)).toBeNull();
	});

	it("inside a link that was not safe gets no link of its own", () => {
		const { container } = renderPicture(
			`<a href="javascript:alert(1)">${IMG}</a>`,
			3000,
		);
		expect(container.querySelectorAll("a")).toHaveLength(1);
		expect(container.querySelector("[href]")).toBeNull();
	});

	it.each([
		"http://cdn.test/p.png",
		"javascript:alert(1)",
		"data:image/png;base64,AAAA",
	])("%s: no picture and no link", (src) => {
		const { container } = renderPicture(`<img src="${src}">`, 3000);
		expect(container.querySelector("img, a")).toBeNull();
	});
});
