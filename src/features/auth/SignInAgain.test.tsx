import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { NAV_TEXT } from "@/components/nav/navText";
import {
	TEXT_BUTTON_BASE,
	TEXT_BUTTON_CLASSES,
} from "@/components/ui/textButton";
import { useAuth } from "@/store/auth";
import { SignInAgain } from "./SignInAgain";

/** A string name matches the whole name in RTL, so «Please sign in again» never counts. */
const signIn = () => screen.getByRole("button", { name: NAV_TEXT.signIn });

/** Every class of a string of classes, so a test can say none of them is on the element. */
const classesOf = (classes: string) => classes.split(" ");

describe("SignInAgain", () => {
	beforeEach(() => {
		useAuth.setState({ isLoggedIn: true, isLoading: false, userId: "u1" });
	});

	it("ends the dead session, so RequireAuth sends the reader to sign in", () => {
		render(<SignInAgain />);
		expect(signIn()).toHaveAttribute("type", "button");
		fireEvent.click(signIn());
		expect(useAuth.getState().isLoggedIn).toBe(false);
	});

	it("is the small primary button by default", () => {
		render(<SignInAgain />);
		expect(signIn()).toHaveClass("h-9", "bg-accent-solid");
	});

	it("as a link looks like Try again beside it, with a finger-sized target", () => {
		render(<SignInAgain variant="link" />);
		expect(signIn()).toHaveClass(...classesOf(TEXT_BUTTON_CLASSES));
		expect(signIn()).not.toHaveClass("h-9", "px-3", "bg-accent-solid");
		fireEvent.click(signIn());
		expect(useAuth.getState().isLoggedIn).toBe(false);
	});

	it("inside a sentence keeps the line's height (WCAG 2.5.8 exempts it)", () => {
		render(<SignInAgain variant="inline" />);
		expect(signIn()).toHaveClass(...classesOf(TEXT_BUTTON_BASE));
		expect(signIn()).not.toHaveClass("pointer-coarse:min-h-11", "h-9");
		fireEvent.click(signIn());
		expect(useAuth.getState().isLoggedIn).toBe(false);
	});
});
