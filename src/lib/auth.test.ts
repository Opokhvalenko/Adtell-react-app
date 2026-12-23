import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportError } from "@/reporting/errors";
import { AuthRequestError, apiLogin, fetchMe } from "./auth";
import { hasSessionHint } from "./sessionHint";

vi.mock("@/reporting/errors", () => ({ reportError: vi.fn() }));

const ME = { id: "u1", email: "reader@example.com" };

const mockFetch = vi.fn();

/** A real `Response`, so a body that is not JSON fails in `.json()` as it would in a browser. */
function answer(status: number, body: string): Promise<Response> {
	return Promise.resolve(
		new Response(body, {
			status,
			headers: { "content-type": "application/json" },
		}),
	);
}

beforeEach(() => {
	mockFetch.mockReset();
	vi.mocked(reportError).mockReset();
	vi.stubGlobal("fetch", mockFetch);
});

afterEach(() => {
	vi.unstubAllGlobals();
	localStorage.clear();
});

describe("fetchMe", () => {
	it("returns the signed-in user", async () => {
		mockFetch.mockReturnValueOnce(answer(200, JSON.stringify(ME)));
		await expect(fetchMe()).resolves.toEqual(ME);
		expect(reportError).not.toHaveBeenCalled();
	});

	it("a session the server ended (401 after the refresh) is no user", async () => {
		mockFetch
			.mockReturnValueOnce(answer(401, "{}"))
			.mockReturnValueOnce(answer(401, "{}"));
		await expect(fetchMe()).resolves.toBeNull();
	});

	it.each([
		["an empty object", "{}"],
		["a number as id", JSON.stringify({ id: 5, email: ME.email })],
		["an empty id", JSON.stringify({ id: "", email: ME.email })],
		["no email", JSON.stringify({ id: ME.id })],
		["null", "null"],
		["invalid JSON", "{"],
	])(
		"%s is a malformed answer, not a signed-out reader",
		async (_case, body) => {
			mockFetch.mockReturnValueOnce(answer(200, body));
			await expect(fetchMe()).rejects.toEqual(new AuthRequestError(0));
			expect(reportError).toHaveBeenCalledTimes(1);
		},
	);

	it("never puts the email in the report", async () => {
		mockFetch.mockReturnValueOnce(
			answer(200, JSON.stringify({ id: 5, email: ME.email })),
		);
		await fetchMe().catch(() => undefined);
		expect(JSON.stringify(vi.mocked(reportError).mock.calls)).not.toContain(
			ME.email,
		);
	});
});

describe("apiLogin", () => {
	it("a sign-in the server accepted is not an error, whatever its body", async () => {
		mockFetch.mockReturnValueOnce(answer(200, "<html>not json</html>"));
		await expect(
			apiLogin(ME.email, "secret-password"),
		).resolves.toBeUndefined();
		// The browser now knows it signed in, so a reload asks /me
		expect(hasSessionHint()).toBe(true);
	});

	it("a refused sign-in carries its status", async () => {
		mockFetch.mockReturnValueOnce(answer(401, "{}"));
		await expect(apiLogin(ME.email, "wrong-password")).rejects.toEqual(
			new AuthRequestError(401),
		);
		expect(hasSessionHint()).toBe(false);
	});
});
