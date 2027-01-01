import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useFirstRowAfterTurn } from "./useFirstRowAfterTurn";

type Props = { pageIndex: number; waiting?: boolean; hasList?: boolean };

/** The pager under a list, as on a phone; `Next` asks for page 2 (index 1). */
function Pager({ pageIndex, waiting = false, hasList = true }: Props) {
	const { listRef, onTurn } = useFirstRowAfterTurn({ pageIndex, waiting });
	return (
		<>
			<input aria-label="Creative ID" />
			{hasList && <ul ref={listRef} tabIndex={-1} />}
			<button type="button" onClick={() => onTurn(1)}>
				Next
			</button>
		</>
	);
}

/** Next pressed, the answer still on its way. */
function turnSlowly() {
	const view = render(<Pager pageIndex={0} />);
	const next = screen.getByRole("button", { name: "Next" });
	next.focus();
	fireEvent.click(next);
	view.rerender(<Pager pageIndex={0} waiting />);
	expect(next).toHaveFocus();
	return { ...view, next };
}

describe("useFirstRowAfterTurn", () => {
	it("waits for a slow answer, and then moves once", () => {
		const { rerender, next } = turnSlowly();
		rerender(<Pager pageIndex={1} />);
		expect(screen.getByRole("list")).toHaveFocus();
		next.focus();
		rerender(<Pager pageIndex={1} />);
		expect(next).toHaveFocus();
	});

	it("works where a pressed button does not take the focus (Safari)", () => {
		const { rerender } = render(<Pager pageIndex={0} />);
		fireEvent.click(screen.getByRole("button", { name: "Next" }));
		rerender(<Pager pageIndex={0} waiting />);
		rerender(<Pager pageIndex={1} />);
		expect(screen.getByRole("list")).toHaveFocus();
	});

	it("leaves a reader who went to another field there", () => {
		const { rerender } = turnSlowly();
		const field = screen.getByRole("textbox");
		field.focus();
		rerender(<Pager pageIndex={1} />);
		expect(field).toHaveFocus();
	});

	it("does not move for the first page of other filters, nor later for the page once asked for", () => {
		const { rerender, next } = turnSlowly();
		rerender(<Pager pageIndex={0} />);
		expect(next).toHaveFocus();
		rerender(<Pager pageIndex={1} />);
		expect(next).toHaveFocus();
	});

	it("an error instead of rows leaves the focus, also after «Try again»", () => {
		const { rerender, next } = turnSlowly();
		rerender(<Pager pageIndex={1} hasList={false} />);
		expect(next).toHaveFocus();
		rerender(<Pager pageIndex={1} />);
		expect(next).toHaveFocus();
	});
});
