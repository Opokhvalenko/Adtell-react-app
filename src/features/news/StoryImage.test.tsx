import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StoryImage } from "./StoryImage";

const URL_1 = "https://img.test/1.jpg";
const URL_2 = "https://img.test/2.jpg";

/** `alt=""` takes the image out of the role tree, so it is found by its tag. */
function img(container: HTMLElement): HTMLImageElement | null {
	return container.querySelector("img");
}

const placeholder = () => screen.queryByTestId("story-image-placeholder");

describe("StoryImage", () => {
	it("a row picture: decorative, lazy, no referrer, cropped to its box", () => {
		const { container } = render(<StoryImage url={URL_1} variant="row" />);
		const image = img(container);
		expect(image).toHaveAttribute("src", URL_1);
		expect(image).toHaveAttribute("alt", "");
		expect(image).toHaveAttribute("loading", "lazy");
		expect(image).toHaveAttribute("decoding", "async");
		expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
		expect(image).toHaveClass("object-cover");
		expect(placeholder()).toBeNull();
	});

	it("the lead picture loads at once, with high priority", () => {
		const { container } = render(<StoryImage url={URL_1} variant="lead" />);
		const image = img(container);
		expect(image).toHaveAttribute("loading", "eager");
		expect(image).toHaveAttribute("fetchpriority", "high");
	});

	it.each(["lead", "row"] as const)(
		"the %s box has its size before anything loads",
		(variant) => {
			const { container } = render(
				<StoryImage url={URL_1} variant={variant} />,
			);
			expect(container.firstElementChild).toHaveClass("aspect-video");
		},
	);

	it("no picture: the placeholder, no img", () => {
		const { container } = render(<StoryImage url={null} variant="row" />);
		expect(img(container)).toBeNull();
		expect(placeholder()).not.toBeNull();
		expect(container.firstElementChild).toHaveClass("aspect-video");
	});

	it("a broken picture gives way to the placeholder in the same box", () => {
		const { container } = render(<StoryImage url={URL_1} variant="row" />);
		const image = img(container);
		if (!image) throw new Error("no img");
		fireEvent.error(image);
		expect(img(container)).toBeNull();
		expect(placeholder()).not.toBeNull();
		expect(container.firstElementChild).toHaveClass("aspect-video");
	});

	it("a new url after a broken one is tried again", () => {
		const { container, rerender } = render(
			<StoryImage url={URL_1} variant="row" />,
		);
		const image = img(container);
		if (!image) throw new Error("no img");
		fireEvent.error(image);
		rerender(<StoryImage url={URL_2} variant="row" />);
		expect(img(container)).toHaveAttribute("src", URL_2);
	});

	it("is hidden from screen readers in every state", () => {
		const { container, rerender } = render(
			<StoryImage url={null} variant="lead" />,
		);
		expect(placeholder()).toHaveAttribute("aria-hidden", "true");
		rerender(<StoryImage url={URL_1} variant="lead" />);
		expect(img(container)).toHaveAttribute("alt", "");
		expect(screen.queryAllByRole("img")).toHaveLength(0);
	});
});
