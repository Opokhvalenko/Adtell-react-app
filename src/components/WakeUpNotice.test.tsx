import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLD_START_HINT_MS } from "@/config/timing";
import WakeUpNotice from "./WakeUpNotice";
import { OFFLINE_TEXT, WAKE_UP_TEXT } from "./wakeUpText";

type Props = { pending: boolean; paused?: boolean };

function setup(initial: Props) {
	const view = render(<WakeUpNotice {...initial} />);
	const region = () => view.container.querySelector("output");
	const first = region();
	return {
		region,
		first,
		rerender: (props: Props) => view.rerender(<WakeUpNotice {...props} />),
	};
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("WakeUpNotice", () => {
	it("pending and paused: the offline line at once", () => {
		const { region } = setup({ pending: true, paused: true });
		expect(region()).toHaveTextContent(OFFLINE_TEXT);
	});

	it("paused without pending (a background refresh of shown data): empty", () => {
		const { region } = setup({ pending: false, paused: true });
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS * 2));
		expect(region()).toBeEmptyDOMElement();
	});

	it("pending, not paused: empty until COLD_START_HINT_MS, then the wake-up line", () => {
		const { region } = setup({ pending: true });
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS - 1));
		expect(region()).toBeEmptyDOMElement();
		act(() => vi.advanceTimersByTime(1));
		expect(region()).toHaveTextContent(WAKE_UP_TEXT);
	});

	it("a long pause never turns into the wake-up line", () => {
		const { region } = setup({ pending: true, paused: true });
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS * 10));
		expect(region()).toHaveTextContent(OFFLINE_TEXT);
		expect(region()).not.toHaveTextContent(WAKE_UP_TEXT);
	});

	it("back online: the offline line goes and the wake-up line needs a fresh wait", () => {
		const { region, rerender } = setup({ pending: true });
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS));
		expect(region()).toHaveTextContent(WAKE_UP_TEXT);

		rerender({ pending: true, paused: true });
		expect(region()).toHaveTextContent(OFFLINE_TEXT);

		rerender({ pending: true, paused: false });
		expect(region()).toBeEmptyDOMElement();
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS - 1));
		expect(region()).toBeEmptyDOMElement();
		act(() => vi.advanceTimersByTime(1));
		expect(region()).toHaveTextContent(WAKE_UP_TEXT);
	});

	it("not pending: empty", () => {
		const { region } = setup({ pending: false });
		act(() => vi.advanceTimersByTime(COLD_START_HINT_MS));
		expect(region()).toBeEmptyDOMElement();
	});

	it("keeps one live region node whatever it says", () => {
		const { region, first, rerender } = setup({ pending: true });
		rerender({ pending: true, paused: true });
		expect(region()).toBe(first);
		rerender({ pending: false, paused: false });
		expect(region()).toBe(first);
		expect(first).toHaveAttribute("aria-live", "polite");
	});
});
