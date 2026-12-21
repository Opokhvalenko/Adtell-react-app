import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockStorage = new Map<string, string>();
vi.mock("@/lib/safe-storage", () => ({
	safeLocalStorage: {
		getItem: (k: string) => mockStorage.get(k) ?? null,
		setItem: (k: string, v: string) => mockStorage.set(k, v),
		removeItem: (k: string) => mockStorage.delete(k),
	},
}));

import { SAVED_VIEWS_TEXT, SavedViewsControls } from "./SavedViewsControls";

beforeEach(() => {
	mockStorage.clear();
});

function storedNames(): unknown[] {
	const raw = mockStorage.get("stats_views") ?? "[]";
	const views: unknown = JSON.parse(raw);
	return Array.isArray(views)
		? views.map((v: { name?: unknown }) => v.name)
		: [];
}

function saveWithName(typed: string) {
	render(
		<SavedViewsControls metrics={["count"]} groupBy="day" onLoad={vi.fn()} />,
	);
	fireEvent.change(
		screen.getByRole("textbox", { name: SAVED_VIEWS_TEXT.nameLabel }),
		{ target: { value: typed } },
	);
	fireEvent.click(screen.getByRole("button", { name: SAVED_VIEWS_TEXT.save }));
}

describe("SavedViewsControls name", () => {
	it("saves the name without surrounding spaces", () => {
		saveWithName("  Mon  ");
		expect(storedNames()).toEqual(["Mon"]);
	});

	it.each(["", "   "])("saves %j as the default name", (typed) => {
		saveWithName(typed);
		expect(storedNames()).toEqual([SAVED_VIEWS_TEXT.defaultName]);
	});
});
