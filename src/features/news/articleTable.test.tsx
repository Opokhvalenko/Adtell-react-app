import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubBoxWidths } from "@/test/boxWidths";
import { renderArticleBody, renderSafeHtml } from "./renderSafeHtml";

const BOX_WIDTH = 300;
const TOO_WIDE = BOX_WIDTH + 1;

let widths: ReturnType<typeof stubBoxWidths>;
let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
	widths = stubBoxWidths(BOX_WIDTH);
	consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
	// React reports wrong nesting and stray whitespace here
	const messages = consoleError.mock.calls;
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
	expect(messages).toEqual([]);
});

const show = (markup: string) =>
	render(<div>{renderSafeHtml(markup)}</div>).container;
const cellTexts = () =>
	screen
		.getAllByRole("row")
		.map((row) => [...row.children].map((cell) => cell.textContent));
const cell = (attributes: string) =>
	show(`<table><tr><td ${attributes}>a</td><td>b</td></tr></table>`)
		.querySelector("td")
		?.getAttributeNames();

describe("tables of a story", () => {
	it("keeps rows, cells and header cells", () => {
		show(
			"<table><tbody><tr><th>Name</th> <th>Size</th></tr> <tr><td>nixpkgs</td> <td>153,230</td></tr></tbody></table>",
		);
		expect(cellTexts()).toEqual([
			["Name", "Size"],
			["nixpkgs", "153,230"],
		]);
		expect(screen.getAllByRole("columnheader")).toHaveLength(2);
	});

	it("keeps caption, head, body and foot, with whitespace between all of them", () => {
		const table = show(
			"<table> <caption>Sizes</caption> <thead> <tr> <th>A</th> </tr> </thead> <tbody> <tr> <td>1</td> </tr> </tbody> <tfoot> <tr> <td>2</td> </tr> </tfoot> </table>",
		).querySelector("table");
		expect([...(table?.children ?? [])].map((part) => part.tagName)).toEqual([
			"CAPTION",
			"THEAD",
			"TBODY",
			"TFOOT",
		]);
	});

	it("an empty header cell is a plain cell: a header without a name says nothing", () => {
		const story = show(
			'<table><tr><th colspan="2"> </th><th>Size</th></tr><tr><td>a</td><td>b</td><td>1</td></tr></table>',
		);
		expect(screen.getAllByRole("columnheader")).toHaveLength(1);
		expect(story.querySelector("td")).toHaveAttribute("colspan", "2");
	});

	it("shows nothing of a column group, its whitespace included", () => {
		const table = show(
			"<table><colgroup> <col> </colgroup><tr><td>a</td></tr></table>",
		).querySelector("table");
		expect(table?.innerHTML).toBe("<tbody><tr><td>a</td></tr></tbody>");
	});

	it("keeps spaces inside a cell", () => {
		show("<table><tr><td>one <em>two</em> three</td><td>b</td></tr></table>");
		expect(cellTexts()).toEqual([["one two three", "b"]]);
	});

	it("puts a table that follows an open paragraph after it, not inside", () => {
		const story = show("<p>text<table><tr><td>a</td></tr></table>");
		expect(story.querySelector("p")).toHaveTextContent(/^text$/);
		expect(story.querySelector("p table")).toBeNull();
		expect(story.querySelector("table")).not.toBeNull();
	});

	it.each(["2", "3", "100"])("keeps a span of %s", (span) => {
		const td = show(
			`<table><tr><td colspan="${span}" rowspan="${span}">a</td></tr></table>`,
		).querySelector("td");
		expect(td).toHaveAttribute("colspan", span);
		expect(td).toHaveAttribute("rowspan", span);
	});

	it("reads each span from its own attribute", () => {
		const td = show(
			'<table><tr><td colspan="2" rowspan="3">a</td></tr></table>',
		).querySelector("td");
		expect(td).toHaveAttribute("colspan", "2");
		expect(td).toHaveAttribute("rowspan", "3");
	});

	it.each([
		"",
		"0",
		"1",
		"101",
		"1000000",
		"-2",
		"2.5",
		"x",
		"2x",
		"1e1",
		"0x10",
	])("drops a span of «%s»", (span) => {
		expect(cell(`colspan="${span}" rowspan="${span}"`)).toEqual([]);
	});

	it("drops every other attribute", () => {
		expect(
			cell(
				'style="color:red" class="x" onclick="alert(1)" width="900" scope="row"',
			),
		).toEqual([]);
		const table = show(
			'<table style="width:900px" class="x" onclick="alert(1)" border="1"><tr id="a" bgcolor="red"><td>a</td></tr></table>',
		);
		expect(table.querySelector("table")?.getAttributeNames()).toEqual([]);
		expect(table.querySelector("tr")?.getAttributeNames()).toEqual([]);
	});

	it("cleans the content of a cell like the rest of the story", () => {
		const story = show(
			'<table><tr><td><script>alert(1)</script><a href="javascript:alert(1)">bad</a></td><td><a href="https://news.test/">good</a><code>x</code><ul><li>item</li></ul><img src="https://cdn.test/p.png" alt="chart"></td></tr></table>',
		);
		expect(story.innerHTML).not.toMatch(/script/);
		expect(screen.getByRole("link", { name: "good" })).toHaveAttribute(
			"href",
			"https://news.test/",
		);
		expect(story.querySelector("td code")).toHaveTextContent("x");
		expect(story.querySelector("td li")).toHaveTextContent("item");
		expect(screen.getByRole("img", { name: "chart" })).toBeInTheDocument();
	});

	it("keeps both tables when one is inside a cell of the other", () => {
		show(
			"<table><tr><td>outer</td><td><table><tr><td>inner</td></tr></table></td></tr></table>",
		);
		const [outer, inner] = screen.getAllByRole("table");
		expect(within(outer as HTMLElement).getByText("inner")).toBe(
			within(inner as HTMLElement).getByText("inner"),
		);
	});

	it("a story with only an empty table is an empty story", () => {
		const empty = "<table> <tr> <td> </td> <td></td> </tr> </table>";
		expect(renderArticleBody(empty, { titles: [] }).isEmpty).toBe(true);
		const filled = "<table><tr><td>a</td></tr></table>";
		expect(renderArticleBody(filled, { titles: [] }).isEmpty).toBe(false);
	});
});

describe("the frame of a table", () => {
	const TABLE = "<table><tr><td>a</td><td>b</td></tr></table>";
	const withCaption = (caption: string) =>
		`<table><caption>${caption}</caption><tr><td>a</td></tr></table>`;
	const frame = () => screen.queryByRole("group");

	it("a table that fits is plain: no tab stop, no name", () => {
		const story = show(TABLE);
		widths.resize(BOX_WIDTH, "div");
		expect(frame()).toBeNull();
		expect(story.querySelector("[tabindex]")).toBeNull();
	});

	it("a table wider than the frame can be reached by Tab and has a name", () => {
		show(TABLE);
		widths.resize(TOO_WIDE, "div");
		expect(frame()).toHaveAttribute("tabindex", "0");
		expect(frame()).toHaveAccessibleName("Table");
	});

	it("notices a table that grows while the frame keeps its size", () => {
		show(TABLE);
		widths.resize(TOO_WIDE, "table");
		expect(frame()).not.toBeNull();
	});

	it.each([
		["its text", "Sizes", "Sizes"],
		["its text in one line", " Sizes\n of <em>disks</em> ", "Sizes of disks"],
		["the usual name when blank", " &nbsp;\u200B", "Table"],
		["no text of a dropped tag", "<script>alert(1)</script>", "Table"],
	])("takes from the caption %s", (_, caption, name) => {
		show(withCaption(caption));
		widths.resize(TOO_WIDE, "div");
		expect(frame()).toHaveAccessibleName(name);
	});

	it("does not take the caption of a table in a cell", () => {
		show(`<table><tr><td>${withCaption("Inner")}</td></tr></table>`);
		widths.resize(TOO_WIDE, "div");
		expect(screen.getAllByRole("group")[0]).toHaveAccessibleName("Table");
	});
});
