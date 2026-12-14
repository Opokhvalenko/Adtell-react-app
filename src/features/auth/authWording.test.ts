import { describe, expect, it } from "vitest";
import { PASSWORD_TOGGLE_TEXT } from "@/components/form/PasswordToggle";
import { NAV_TEXT } from "@/components/nav/navText";
import { LOGIN_TEXT, REGISTER_TEXT } from "./AuthForm";

describe("auth wording", () => {
	it("is one pair everywhere: Sign in / Sign out, plus Sign up", () => {
		expect(LOGIN_TEXT.title).toBe("Sign in");
		expect(LOGIN_TEXT.submit).toBe("Sign in");
		expect(REGISTER_TEXT.title).toBe("Sign up");
		expect(NAV_TEXT.signIn).toBe("Sign in");
		expect(NAV_TEXT.signUp).toBe("Sign up");
		expect(NAV_TEXT.signOut).toBe("Sign out");
	});

	it("never says Login or Logout", () => {
		const texts = [
			...Object.values(LOGIN_TEXT),
			...Object.values(REGISTER_TEXT),
			...Object.values(NAV_TEXT),
			...Object.values(PASSWORD_TOGGLE_TEXT),
		];
		for (const text of texts) expect(text).not.toMatch(/\blog ?(in|out)\b/i);
	});
});
