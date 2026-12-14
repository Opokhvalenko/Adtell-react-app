import { describe, expect, it } from "vitest";
import {
	authLinkTo,
	hasPendingRedirect,
	isAuthPath,
	isOnPath,
	nextPathFrom,
	nextTargetFrom,
	safeNextPath,
} from "./redirect";

describe("safeNextPath", () => {
	it.each([
		["/news/abc", "/news/abc"],
		["/stats?range=7d", "/stats?range=7d"],
		["/news/%D0%B0", "/news/%D0%B0"],
		["/news/новина", "/news/новина"],
		["/..", "/.."],
		["/%252f%252fx", "/%252f%252fx"],
		[`/${"a".repeat(511)}`, `/${"a".repeat(511)}`],
	])("keeps the in-app path %s", (raw, expected) => {
		expect(safeNextPath(raw)).toBe(expected);
	});

	it.each([
		["another site", "https://evil.example"],
		["protocol-relative", "//evil.example"],
		["script scheme", "javascript:alert(1)"],
		["backslash", "/\\evil.example"],
		["encoded slashes", "/%2f%2fevil.example"],
		["encoded backslash", "/%5cevil.example"],
		["control character", "/news\n/x"],
		["empty", ""],
		["no leading slash", "news/abc"],
		["too long", `/${"a".repeat(600)}`],
		["malformed encoding", "/%E0%A4%A"],
		["back to login", "/login"],
		["back to sign-up", "/register?x=1"],
		["login with a trailing slash", "/login/"],
		["login in capitals", "/LOGIN"],
		["sign-up with slashes", "/register//"],
		["percent-encoded login", "/%6cogin"],
		["encoded tab", "/%09/evil.example"],
		["raw tab", "/\t/evil.example"],
		["one over the limit", `/${"a".repeat(512)}`],
	])("falls back to home for %s", (_name, raw) => {
		expect(safeNextPath(raw)).toBe("/");
	});

	it("accepts a router location and keeps its query and hash", () => {
		expect(
			safeNextPath({ pathname: "/news/a1", search: "?p=2", hash: "#top" }),
		).toBe("/news/a1?p=2#top");
	});

	it.each([null, undefined, 42, {}, { pathname: 5 }])(
		"falls back to home for %o",
		(raw) => {
			expect(safeNextPath(raw)).toBe("/");
		},
	);
});

describe("nextPathFrom", () => {
	it("prefers the location the guard saved", () => {
		expect(
			nextPathFrom({ from: { pathname: "/stats" } }, "?next=/ads/demo"),
		).toBe("/stats");
	});

	it("uses ?next= from the backend pages when there is no saved location", () => {
		expect(nextPathFrom(null, "?next=%2Fads%2Fcreate")).toBe("/ads/create");
	});

	it("goes home when neither is there", () => {
		expect(nextPathFrom(undefined, "")).toBe("/");
	});
});

describe("hasPendingRedirect", () => {
	it.each([
		[undefined, ""],
		[{ from: { pathname: "/" } }, ""],
		[null, "?next=https%3A%2F%2Fevil.example"],
	])("is false when nothing safe is waiting (%o, %s)", (state, search) => {
		expect(hasPendingRedirect(state, search)).toBe(false);
	});

	it("an unsafe saved location is not replaced by ?next=", () => {
		expect(nextPathFrom({ from: "//evil.example" }, "?next=/stats")).toBe("/");
	});
});

describe("nextTargetFrom", () => {
	it("keeps only the url and title strings of the feed card state", () => {
		const target = nextTargetFrom(
			{
				from: {
					pathname: "/news/a1",
					state: { url: "https://x/1", title: "T", html: "<b>", n: 1 },
				},
			},
			"",
		);
		expect(target).toEqual({
			path: "/news/a1",
			state: { url: "https://x/1", title: "T" },
			fullReload: false,
		});
	});

	it("drops state that is not an object of strings", () => {
		const target = nextTargetFrom(
			{ from: { pathname: "/news/a1", state: { url: 5 } } },
			"",
		);
		expect(target.state).toBeUndefined();
	});

	it("keeps a string url without a non-string title", () => {
		const target = nextTargetFrom(
			{
				from: { pathname: "/news/a1", state: { url: "https://x/1", title: 7 } },
			},
			"",
		);
		expect(target.state).toStrictEqual({ url: "https://x/1" });
	});

	it.each(["/create-lineitem/", "/Create-LineItem", "/Create-Lineitem/"])(
		"treats %s like the backend page",
		(next) => {
			expect(
				nextTargetFrom(null, `?next=${encodeURIComponent(next)}`).fullReload,
			).toBe(true);
		},
	);

	it("sends a guest from the Advertise CTA back to the SPA form, without a full load", () => {
		expect(nextTargetFrom({ from: { pathname: "/ads/create" } }, "")).toEqual({
			path: "/ads/create",
			state: undefined,
			fullReload: false,
		});
	});

	it("asks for a full page load for a backend page, query included", () => {
		expect(nextTargetFrom(null, "?next=%2Fcreate-lineitem%3Fa%3D1")).toEqual({
			path: "/create-lineitem?a=1",
			state: undefined,
			fullReload: true,
		});
	});
});

describe("authLinkTo", () => {
	const saved = { from: { pathname: "/stats" } };

	it("keeps ?next= and the saved page between the sign-in and sign-up pages", () => {
		expect(
			authLinkTo("/login", {
				pathname: "/register",
				search: "?next=%2Fstats",
				state: saved,
			}),
		).toEqual({
			to: { pathname: "/login", search: "?next=%2Fstats" },
			state: saved,
		});
	});

	it("links to itself with the same query on its own page", () => {
		expect(
			authLinkTo("/register", {
				pathname: "/register/",
				search: "?next=%2Fstats",
				state: null,
			}).to,
		).toEqual({ pathname: "/register", search: "?next=%2Fstats" });
	});

	it("carries nothing from any other page", () => {
		expect(
			authLinkTo("/login", {
				pathname: "/news/42",
				search: "?x=1",
				state: saved,
			}),
		).toEqual({ to: { pathname: "/login", search: "" }, state: undefined });
	});

	it("puts the saved page into ?next=, so the link also works in a new tab", () => {
		expect(
			authLinkTo("/register", {
				pathname: "/login",
				search: "",
				state: { from: { pathname: "/stats", search: "?day=1" } },
			}).to.search,
		).toBe("?next=%2Fstats%3Fday%3D1");
	});

	it("drops an unsafe next and every other parameter", () => {
		const link = (search: string) =>
			authLinkTo("/login", { pathname: "/register", search, state: null }).to
				.search;
		expect(link("?next=%2F%2Fevil.example&x=1")).toBe("");
		expect(link("?next=%2Fstats&utm=a")).toBe("?next=%2Fstats");
		expect(link("?utm=a")).toBe("");
	});

	it("works with no query and no state", () => {
		expect(
			authLinkTo("/register", { pathname: "/login", search: "", state: null }),
		).toEqual({ to: { pathname: "/register", search: "" }, state: undefined });
	});

	it("passes on only the saved page, never a prefilled email", () => {
		expect(
			authLinkTo("/login", {
				pathname: "/register",
				search: "",
				state: { ...saved, email: "a@example.com" },
			}).state,
		).toEqual(saved);
		expect(
			authLinkTo("/login", {
				pathname: "/register",
				search: "",
				state: { email: "a@example.com" },
			}).state,
		).toBeUndefined();
	});
});

describe("isAuthPath", () => {
	it.each([
		["/login", true],
		["/register", true],
		["/login/", true],
		["/", false],
		["/stats", false],
		["/loginx", false],
	])("%s → %s", (path, expected) => {
		expect(isAuthPath(path)).toBe(expected);
	});
});

describe("isOnPath", () => {
	it("matches the way the router does", () => {
		expect(isOnPath("/Login/", "/login")).toBe(true);
		expect(isOnPath("/register", "/login")).toBe(false);
	});
});
