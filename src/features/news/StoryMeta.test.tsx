import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { StoryMeta } from "./StoryMeta";

it("a long site name is one text that may break after each dot", () => {
	const name = "wwws.nightwatchcybersecurity.com";
	render(
		<StoryMeta
			item={{
				id: "1",
				title: "A story",
				link: `https://${name}/a`,
				date: null,
				image: null,
				excerpt: null,
				points: null,
				comments: null,
				discussionUrl: null,
			}}
			tag={null}
		/>,
	);
	const shown = screen.getByText(name);
	expect(shown.innerHTML).toBe("wwws.<wbr>nightwatchcybersecurity.<wbr>com");
});
