import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MY_ADS_TEXT } from "../myAdsText";
import { CreativeThumb } from "./CreativeThumb";

const URL_1 = "/api/creative-images/3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b";
const URL_2 = "/api/creative-images/0a1b2c3d-4e5f-4a7b-9c8d-7e6f5a4b3c2d";

/** `alt=""` takes the image out of the role tree, so it is found by its tag. */
function img(container: HTMLElement): HTMLImageElement | null {
	return container.querySelector("img");
}

describe("CreativeThumb", () => {
	it("an image: decorative, lazy, scaled to fit", () => {
		const { container } = render(
			<CreativeThumb preview={{ kind: "image", url: URL_1 }} />,
		);
		const image = img(container);
		expect(image).toHaveAttribute("src", URL_1);
		expect(image).toHaveAttribute("alt", "");
		expect(image).toHaveAttribute("loading", "lazy");
		expect(image).toHaveClass("object-contain");
		expect(screen.queryByText(MY_ADS_TEXT.previewNone)).toBeNull();
	});

	it("a broken image shows «No preview» instead", () => {
		const { container } = render(
			<CreativeThumb preview={{ kind: "image", url: URL_1 }} />,
		);
		const image = img(container);
		if (!image) throw new Error("no img");
		fireEvent.error(image);
		expect(img(container)).toBeNull();
		expect(screen.getByText(MY_ADS_TEXT.previewNone)).toBeInTheDocument();
	});

	it("a new url after a broken one gets a fresh try", () => {
		const { container, rerender } = render(
			<CreativeThumb preview={{ kind: "image", url: URL_1 }} />,
		);
		const image = img(container);
		if (!image) throw new Error("no img");
		fireEvent.error(image);
		rerender(<CreativeThumb preview={{ kind: "image", url: URL_2 }} />);
		expect(img(container)).toHaveAttribute("src", URL_2);
	});

	it("html is named, never drawn: no img, no iframe", () => {
		const { container } = render(<CreativeThumb preview={{ kind: "html" }} />);
		expect(screen.getByText(MY_ADS_TEXT.previewHtml)).toBeInTheDocument();
		expect(img(container)).toBeNull();
		expect(container.querySelector("iframe")).toBeNull();
	});

	it("none shows «No preview» and no img", () => {
		const { container } = render(<CreativeThumb preview={{ kind: "none" }} />);
		expect(screen.getByText(MY_ADS_TEXT.previewNone)).toBeInTheDocument();
		expect(img(container)).toBeNull();
	});

	it.each([{ kind: "html" } as const, { kind: "none" } as const])(
		"the placeholder ($kind) is hidden from screen readers",
		(preview) => {
			const { container } = render(<CreativeThumb preview={preview} />);
			const text = container.querySelector("span");
			expect(text).toHaveAttribute("aria-hidden", "true");
		},
	);
});
