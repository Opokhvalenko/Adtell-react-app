import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedItem } from "@/types/feed";
import { LeadStory } from "./LeadStory";
import { StoryImage } from "./StoryImage";
import { StoryRow } from "./StoryRow";

const URL_1 = "https://img.test/1.jpg";
const URL_2 = "https://img.test/2.jpg";
const ID_1 = "6b3680a7d3c6e79bff307cc4";
const ID_2 = "6b3677546acbad9071777bd8";

const resized = (id: string, width: number) =>
	`/_vercel/image?url=https%3A%2F%2Fadtell-api.onrender.com%2Fapi%2Ffeed-images%2F${id}&w=${width}&q=75`;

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
		const { container } = render(
			<StoryImage id={ID_1} url={URL_1} variant="row" />,
		);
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
		const { container } = render(
			<StoryImage id={ID_1} url={URL_1} variant="lead" />,
		);
		const image = img(container);
		expect(image).toHaveAttribute("loading", "eager");
		expect(image).toHaveAttribute("fetchpriority", "high");
	});

	it("the lead picture is shown whole, never cropped", () => {
		const { container } = render(
			<StoryImage id={ID_1} url={URL_1} variant="lead" />,
		);
		expect(img(container)).toHaveClass("object-contain");
		expect(img(container)).not.toHaveClass("object-cover");
	});

	it.each(["lead", "row"] as const)(
		"the %s box has its size before anything loads",
		(variant) => {
			const { container } = render(
				<StoryImage id={ID_1} url={URL_1} variant={variant} />,
			);
			expect(container.firstElementChild).toHaveClass("aspect-video");
		},
	);

	it("no picture: the placeholder, no img", () => {
		const { container } = render(
			<StoryImage id={ID_1} url={null} variant="row" />,
		);
		expect(img(container)).toBeNull();
		expect(placeholder()).not.toBeNull();
		expect(container.firstElementChild).toHaveClass("aspect-video");
	});

	it("a broken picture gives way to the placeholder in the same box", () => {
		const { container } = render(
			<StoryImage id={ID_1} url={URL_1} variant="row" />,
		);
		fireEvent.error(shown(container));
		expect(img(container)).toBeNull();
		expect(placeholder()).not.toBeNull();
		expect(container.firstElementChild).toHaveClass("aspect-video");
	});

	it("a new url after a broken one is tried again", () => {
		const { container, rerender } = render(
			<StoryImage id={ID_1} url={URL_1} variant="row" />,
		);
		fireEvent.error(shown(container));
		rerender(<StoryImage id={ID_2} url={URL_2} variant="row" />);
		expect(img(container)).toHaveAttribute("src", URL_2);
	});

	describe("on a Vercel build (the image service is on)", () => {
		beforeEach(() => {
			vi.stubEnv("VITE_IMAGE_OPTIMIZER", "vercel");
		});
		afterEach(() => {
			vi.unstubAllEnvs();
		});

		it("the lead: 828 px, still at once, high priority, no referrer", () => {
			const { container } = render(
				<StoryImage id={ID_1} url={URL_1} variant="lead" />,
			);
			const image = img(container);
			expect(image).toHaveAttribute("src", resized(ID_1, 828));
			expect(image).toHaveClass("object-contain");
			expect(image).toHaveAttribute("loading", "eager");
			expect(image).toHaveAttribute("fetchpriority", "high");
			expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
			expect(container.firstElementChild).toHaveClass("aspect-video");
		});

		it("a row: 256 px, still lazy, no referrer, cropped to its box", () => {
			const { container } = render(
				<StoryImage id={ID_1} url={URL_1} variant="row" />,
			);
			const image = img(container);
			expect(image).toHaveAttribute("src", resized(ID_1, 256));
			expect(image).toHaveClass("object-cover");
			expect(image).toHaveAttribute("loading", "lazy");
			expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
			expect(container.firstElementChild).toHaveClass("aspect-video");
		});

		it.each([
			["the top story", LeadStory, 828],
			["a story in a list", StoryRow, 256],
		])("%s asks for its picture by its own id", (_, Story, width) => {
			const item: FeedItem = {
				id: ID_2,
				title: "A story",
				link: "https://news.example/2",
				date: null,
				excerpt: null,
				points: null,
				comments: null,
				discussionUrl: null,
				image: URL_2,
			};
			const { container } = render(<Story item={item} />, {
				wrapper: MemoryRouter,
			});
			expect(img(container)).toHaveAttribute("src", resized(ID_2, width));
		});

		it("a story without a picture asks the service for nothing", () => {
			const { container } = render(
				<StoryImage id={ID_1} url={null} variant="row" />,
			);
			expect(img(container)).toBeNull();
			expect(placeholder()).not.toBeNull();
		});

		it.each([
			["lead", "eager", "high"],
			["row", "lazy", "auto"],
		] as const)(
			"the service fails (400, 404, 402 over the limit): the %s shows the source picture, the same way",
			(variant, loading, priority) => {
				const { container } = render(
					<StoryImage id={ID_1} url={URL_1} variant={variant} />,
				);
				const first = img(container);
				fireEvent.error(shown(container));
				const image = img(container);
				expect(image).not.toBe(first);
				expect(image).toHaveAttribute("src", URL_1);
				expect(image).toHaveAttribute("loading", loading);
				expect(image).toHaveAttribute("fetchpriority", priority);
				expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
				expect(placeholder()).toBeNull();
			},
		);

		it.each(["lead", "row"] as const)(
			"the %s source picture fails too: the placeholder in the same box",
			(variant) => {
				const { container } = render(
					<StoryImage id={ID_1} url={URL_1} variant={variant} />,
				);
				fireEvent.error(shown(container));
				fireEvent.error(shown(container));
				expect(img(container)).toBeNull();
				expect(placeholder()).not.toBeNull();
				expect(container.firstElementChild).toHaveClass("aspect-video");
			},
		);

		it("another picture after a fallback starts again with the resized version", () => {
			const { container, rerender } = render(
				<StoryImage id={ID_1} url={URL_1} variant="row" />,
			);
			fireEvent.error(shown(container));
			rerender(<StoryImage id={ID_2} url={URL_2} variant="row" />);
			expect(img(container)).toHaveAttribute("src", resized(ID_2, 256));
		});
	});

	it("off (dev, preview, e2e): the lead shows the source picture", () => {
		const { container } = render(
			<StoryImage id={ID_1} url={URL_1} variant="lead" />,
		);
		const image = img(container);
		expect(image).toHaveAttribute("src", URL_1);
	});

	it("is hidden from screen readers in every state", () => {
		const { container, rerender } = render(
			<StoryImage id={ID_1} url={null} variant="lead" />,
		);
		expect(placeholder()).toHaveAttribute("aria-hidden", "true");
		rerender(<StoryImage id={ID_1} url={URL_1} variant="lead" />);
		expect(img(container)).toHaveAttribute("alt", "");
		expect(screen.queryAllByRole("img")).toHaveLength(0);
	});
});
