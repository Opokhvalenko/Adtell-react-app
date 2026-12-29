import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubBoxWidths } from "@/test/boxWidths";
import { ARTICLE_TEXT } from "./articleText";
import { CodeBlock } from "./CodeBlock";
import { renderSafeHtml } from "./renderSafeHtml";

const BOX_WIDTH = 300;

let widths: ReturnType<typeof stubBoxWidths>;
const resize = (width: number) => widths.resize(width, "pre");

beforeEach(() => {
	widths = stubBoxWidths(BOX_WIDTH);
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const group = () => screen.queryByRole("group", { name: "Code sample" });

describe("CodeBlock", () => {
	it("a block that fits is plain: no tab stop, no name", () => {
		const { container } = render(<CodeBlock>x = 1</CodeBlock>);
		resize(BOX_WIDTH);
		expect(group()).toBeNull();
		expect(container.querySelector("pre")).not.toHaveAttribute("tabindex");
	});

	it("a block wider than its box can be reached by Tab and has a name", () => {
		render(<CodeBlock>x = 1</CodeBlock>);
		resize(BOX_WIDTH + 1);
		expect(group()).toHaveAttribute("tabindex", "0");
		expect(group()).toHaveTextContent("x = 1");
	});

	it("follows the size: a phone turned to landscape and back", () => {
		render(<CodeBlock>x = 1</CodeBlock>);
		resize(BOX_WIDTH + 1);
		expect(group()).not.toBeNull();
		resize(BOX_WIDTH);
		expect(group()).toBeNull();
		resize(BOX_WIDTH + 1);
		expect(group()).not.toBeNull();
	});

	it("wider code in a box of the same size is noticed too", () => {
		const { rerender } = render(<CodeBlock>x</CodeBlock>);
		expect(group()).toBeNull();
		widths.setContentWidth(BOX_WIDTH + 1);
		rerender(<CodeBlock>x = 1</CodeBlock>);
		expect(group()).not.toBeNull();
	});

	it("stops watching when the story closes", () => {
		const { unmount } = render(<CodeBlock>x = 1</CodeBlock>);
		expect(widths.watcherCount()).toBeGreaterThan(0);
		unmount();
		expect(widths.watcherCount()).toBe(0);
	});

	it("every <pre> of a story is one", () => {
		render(
			<div>
				{renderSafeHtml("<pre><code>a</code></pre><p>text</p><pre>b</pre>")}
			</div>,
		);
		resize(BOX_WIDTH + 1);
		const blocks = screen.getAllByRole("group", {
			name: ARTICLE_TEXT.codeBlock,
		});
		expect(blocks.map((block) => block.textContent)).toEqual(["a", "b"]);
	});
});
