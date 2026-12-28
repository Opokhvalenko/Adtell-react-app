import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoryImage } from "./StoryImage";
import { LEAD_IMAGE_SIZES, optimizedUrl } from "./storyImageSources";

const URL_1 = "https://img.test/1.jpg";
const URL_2 = "https://img.test/2.jpg";

/** `alt=""` takes the image out of the role tree, so it is found by its tag. */
function img(container: HTMLElement): HTMLImageElement | null {
	return container.querySelector("img");
}

/** The img that must be there, for firing its events. */
function shown(container: HTMLElement): HTMLImageElement {
	const image = img(container);
	if (!image) throw new Error("no img");
	return image;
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

	it("the lead picture is shown whole, never cropped", () => {
		const { container } = render(<StoryImage url={URL_1} variant="lead" />);
		expect(img(container)).toHaveClass("object-contain");
		expect(img(container)).not.toHaveClass("object-cover");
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
		fireEvent.error(shown(container));
		expect(img(container)).toBeNull();
		expect(placeholder()).not.toBeNull();
		expect(container.firstElementChild).toHaveClass("aspect-video");
	});

	it("a new url after a broken one is tried again", () => {
		const { container, rerender } = render(
			<StoryImage url={URL_1} variant="row" />,
		);
		fireEvent.error(shown(container));
		rerender(<StoryImage url={URL_2} variant="row" />);
		expect(img(container)).toHaveAttribute("src", URL_2);
	});

	describe("on a Vercel build (the image service is on)", () => {
		beforeEach(() => {
			vi.stubEnv("VITE_IMAGE_OPTIMIZER", "vercel");
		});
		afterEach(() => {
			vi.unstubAllEnvs();
		});

		it("the lead: resized versions, still at once, high priority, no referrer", () => {
			const { container } = render(<StoryImage url={URL_1} variant="lead" />);
			const image = img(container);
			expect(image).toHaveAttribute("src", optimizedUrl(URL_1, 828));
			expect(image).toHaveAttribute(
				"srcset",
				`${optimizedUrl(URL_1, 828)} 828w, ${optimizedUrl(URL_1, 1536)} 1536w`,
			);
			expect(image).toHaveAttribute("sizes", LEAD_IMAGE_SIZES);
			expect(image).toHaveClass("object-contain");
			expect(image).toHaveAttribute("loading", "eager");
			expect(image).toHaveAttribute("fetchpriority", "high");
			expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
			expect(container.firstElementChild).toHaveClass("aspect-video");
		});

		it("a row keeps the source picture: no srcset, no sizes", () => {
			const { container } = render(<StoryImage url={URL_1} variant="row" />);
			const image = img(container);
			expect(image).toHaveAttribute("src", URL_1);
			expect(image).not.toHaveAttribute("srcset");
			expect(image).not.toHaveAttribute("sizes");
		});

		it("a row's error goes straight to the placeholder", () => {
			const { container } = render(<StoryImage url={URL_1} variant="row" />);
			fireEvent.error(shown(container));
			expect(img(container)).toBeNull();
			expect(placeholder()).not.toBeNull();
		});

		it("the service fails (400, 404, 402 over the limit): the source picture, the same way", () => {
			const { container } = render(<StoryImage url={URL_1} variant="lead" />);
			const first = img(container);
			fireEvent.error(shown(container));
			const image = img(container);
			expect(image).not.toBe(first);
			expect(image).toHaveAttribute("src", URL_1);
			expect(image).not.toHaveAttribute("srcset");
			expect(image).not.toHaveAttribute("sizes");
			expect(image).toHaveAttribute("loading", "eager");
			expect(image).toHaveAttribute("fetchpriority", "high");
			expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
			expect(placeholder()).toBeNull();
		});

		it("the source picture fails too: the placeholder in the same box", () => {
			const { container } = render(<StoryImage url={URL_1} variant="lead" />);
			fireEvent.error(shown(container));
			fireEvent.error(shown(container));
			expect(img(container)).toBeNull();
			expect(placeholder()).not.toBeNull();
			expect(container.firstElementChild).toHaveClass("aspect-video");
		});

		it("a new url after a fallback starts again with the resized version", () => {
			const { container, rerender } = render(
				<StoryImage url={URL_1} variant="lead" />,
			);
			fireEvent.error(shown(container));
			rerender(<StoryImage url={URL_2} variant="lead" />);
			expect(img(container)).toHaveAttribute("src", optimizedUrl(URL_2, 828));
		});
	});

	it("off (dev, preview, e2e): the lead shows the source picture, no srcset", () => {
		const { container } = render(<StoryImage url={URL_1} variant="lead" />);
		const image = img(container);
		expect(image).toHaveAttribute("src", URL_1);
		expect(image).not.toHaveAttribute("srcset");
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
