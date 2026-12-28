import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ARTICLE_TEXT } from "./articleText";
import { CodeBlock } from "./CodeBlock";
import { renderSafeHtml } from "./renderSafeHtml";

const BOX_WIDTH = 300;

/** jsdom has no layout: the test sets the widths and tells the observers about a new size. */
let contentWidth = BOX_WIDTH;
const observers = new Set<() => void>();

class ManualResizeObserver implements ResizeObserver {
	private readonly notify: () => void;
	constructor(callback: ResizeObserverCallback) {
		this.notify = () => callback([], this);
	}
	/** Reports once at the start, as the real one does. */
	observe() {
		observers.add(this.notify);
		this.notify();
	}
	unobserve() {
		observers.delete(this.notify);
	}
	disconnect() {
		observers.delete(this.notify);
	}
}

function resize(width: number) {
	contentWidth = width;
	act(() => {
		for (const notify of observers) notify();
	});
}

beforeEach(() => {
	contentWidth = BOX_WIDTH;
	observers.clear();
	vi.stubGlobal("ResizeObserver", ManualResizeObserver);
	vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(BOX_WIDTH);
	vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(
		() => contentWidth,
	);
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
		contentWidth = BOX_WIDTH + 1;
		rerender(<CodeBlock>x = 1</CodeBlock>);
		expect(group()).not.toBeNull();
	});

	it("stops watching when the story closes", () => {
		const { unmount } = render(<CodeBlock>x = 1</CodeBlock>);
		expect(observers.size).toBe(1);
		unmount();
		expect(observers.size).toBe(0);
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
