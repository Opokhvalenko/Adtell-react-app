import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import Form from "./Form";
import FormField from "./FormField";
import { PASSWORD_TOGGLE_TEXT } from "./PasswordToggle";

const Schema = z.object({
	password: z.string().min(1, "Enter a password"),
	confirm: z.string(),
});
type Values = z.infer<typeof Schema>;

function renderFields(onSubmit: (v: Values) => unknown = () => {}) {
	render(
		<Form<Values>
			schema={Schema}
			defaultValues={{ password: "", confirm: "" }}
			onSubmit={async (v) => {
				await onSubmit(v);
			}}
		>
			<FormField<Values>
				name="password"
				label="Password"
				type="password"
				autoComplete="new-password"
			/>
			<FormField<Values>
				name="confirm"
				label="Confirm Password"
				type="password"
				autoComplete="new-password"
			/>
			<button type="submit">Send</button>
		</Form>,
	);
}

const input = (label: string): HTMLInputElement =>
	screen.getByLabelText(label, { selector: "input" });

/** The «Show password» button inside the field with this label. */
function toggleOf(label: string): HTMLButtonElement {
	const field = input(label);
	const wrapper = field.parentElement;
	if (!wrapper) throw new Error("no wrapper");
	const button = wrapper.querySelector("button");
	if (!button) throw new Error("no toggle");
	return button;
}

function press(button: HTMLButtonElement) {
	fireEvent.mouseDown(button);
	fireEvent.click(button);
}

describe("password field «Show password»", () => {
	it("is a plain button with a constant name, pressed state and the field it controls", () => {
		renderFields();
		const toggle = toggleOf("Password");
		expect(toggle).toHaveAttribute("type", "button");
		expect(toggle).toHaveAccessibleName(PASSWORD_TOGGLE_TEXT.show);
		expect(toggle).toHaveAttribute("aria-pressed", "false");
		expect(toggle).toHaveAttribute("aria-controls", input("Password").id);
		expect(input("Password")).toHaveAttribute("type", "password");
	});

	it("shows and hides the password, keeping the name and autocomplete", () => {
		renderFields();
		const toggle = toggleOf("Password");

		press(toggle);
		expect(input("Password")).toHaveAttribute("type", "text");
		expect(toggle).toHaveAttribute("aria-pressed", "true");
		expect(toggle).toHaveAccessibleName(PASSWORD_TOGGLE_TEXT.show);
		expect(input("Password")).toHaveAttribute("autocomplete", "new-password");

		press(toggle);
		expect(input("Password")).toHaveAttribute("type", "password");
		expect(toggle).toHaveAttribute("aria-pressed", "false");
	});

	it("keeps focus and the caret in the field when pressed with a mouse", () => {
		renderFields();
		const field = input("Password");
		fireEvent.change(field, { target: { value: "пароль🚀12" } });
		field.focus();
		field.setSelectionRange(2, 4);

		// jsdom keeps the selection on a type change, a browser may not: check the restore runs
		const restore = vi.spyOn(field, "setSelectionRange");
		const down = fireEvent.mouseDown(toggleOf("Password"));
		// preventDefault: the browser does not move focus to the button
		expect(down).toBe(false);
		fireEvent.click(toggleOf("Password"));

		expect(field).toHaveFocus();
		expect(field.type).toBe("text");
		expect(restore).toHaveBeenCalledWith(2, 4);
		expect([field.selectionStart, field.selectionEnd]).toEqual([2, 4]);
		expect(field.value).toBe("пароль🚀12");
	});

	it("toggles each field on its own", () => {
		renderFields();
		press(toggleOf("Confirm Password"));
		expect(input("Confirm Password")).toHaveAttribute("type", "text");
		expect(input("Password")).toHaveAttribute("type", "password");
	});

	it("hides every field again after an invalid submit", async () => {
		renderFields();
		press(toggleOf("Password"));
		press(toggleOf("Confirm Password"));

		fireEvent.click(screen.getByRole("button", { name: "Send" }));

		expect(await screen.findByText("Enter a password")).toBeInTheDocument();
		expect(input("Password")).toHaveAttribute("type", "password");
		expect(input("Confirm Password")).toHaveAttribute("type", "password");
		expect(toggleOf("Password")).toHaveAttribute("aria-pressed", "false");
	});

	it("hides the password while a valid submit is pending, and after it", async () => {
		let finish: () => void = () => {};
		const onSubmit = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					finish = resolve;
				}),
		);
		renderFields(onSubmit);
		fireEvent.change(input("Password"), { target: { value: "secret-123" } });
		press(toggleOf("Password"));
		expect(input("Password")).toHaveAttribute("type", "text");

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Send" }));
		});
		expect(onSubmit).toHaveBeenCalledOnce();
		expect(input("Password")).toHaveAttribute("type", "password");

		await act(async () => finish());
		expect(input("Password")).toHaveAttribute("type", "password");

		// Shown again only by a new press
		press(toggleOf("Password"));
		expect(input("Password")).toHaveAttribute("type", "text");
	});
});
