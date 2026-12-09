import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buttonClasses } from "./Button";
import CopyButton from "./CopyButton";

const originalClipboard = navigator.clipboard;
afterEach(() => {
	cleanup();
	Object.assign(navigator, { clipboard: originalClipboard });
});

describe("CopyButton", () => {
	it("a second copy restarts the «Copied!» time instead of being cut short", async () => {
		vi.useFakeTimers();
		try {
			Object.assign(navigator, {
				clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
			});
			render(<CopyButton text="hello" />);
			const button = screen.getByRole("button");

			await act(async () => fireEvent.click(button));
			act(() => vi.advanceTimersByTime(1000));
			await act(async () => fireEvent.click(button));
			// 2000 ms after the first click: its timer would have reset the label at 1500
			act(() => vi.advanceTimersByTime(1000));
			expect(button).toHaveTextContent("Copied!");

			act(() => vi.advanceTimersByTime(600));
			expect(button).toHaveTextContent("Copy");
		} finally {
			vi.useRealTimers();
		}
	});

	it("renders with default label", () => {
		render(<CopyButton text="hello" />);
		expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
	});

	it("shows 'Copied!' after successful copy", async () => {
		Object.assign(navigator, {
			clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
		});

		render(<CopyButton text="hello" />);
		fireEvent.click(screen.getByRole("button"));

		await waitFor(() => {
			expect(screen.getByText("Copied!")).toBeInTheDocument();
		});
		expect(navigator.clipboard.writeText).toHaveBeenCalledWith("hello");
	});

	it("shows 'Failed to copy' when clipboard API rejects", async () => {
		Object.assign(navigator, {
			clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
		});

		render(<CopyButton text="hello" />);
		fireEvent.click(screen.getByRole("button"));

		await waitFor(() => {
			expect(screen.getByText("Failed to copy")).toBeInTheDocument();
		});
	});

	it("calls onCopied callback on success", async () => {
		Object.assign(navigator, {
			clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
		});
		const onCopied = vi.fn();

		render(<CopyButton text="hello" onCopied={onCopied} />);
		fireEvent.click(screen.getByRole("button"));

		await waitFor(() => {
			expect(onCopied).toHaveBeenCalledOnce();
		});
	});

	it("shows its own label", () => {
		render(<CopyButton text="hello" label="Copy JSON" />);
		expect(
			screen.getByRole("button", { name: "Copy JSON" }),
		).toBeInTheDocument();
	});

	it("reads a function text only on click", async () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.assign(navigator, { clipboard: { writeText } });
		const text = vi.fn(() => "big value");

		render(<CopyButton text={text} />);
		expect(text).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button"));

		await waitFor(() => expect(writeText).toHaveBeenCalledWith("big value"));
		expect(text).toHaveBeenCalledOnce();
	});

	it("shows 'Failed to copy' when the text function throws", async () => {
		Object.assign(navigator, {
			clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
		});

		render(
			<CopyButton
				text={() => {
					throw new TypeError("circular");
				}}
			/>,
		);
		fireEvent.click(screen.getByRole("button"));

		expect(await screen.findByText("Failed to copy")).toBeInTheDocument();
	});

	it("shows 'Failed to copy' when there is no clipboard API", async () => {
		Object.assign(navigator, { clipboard: undefined });

		render(<CopyButton text="hello" />);
		fireEvent.click(screen.getByRole("button"));

		expect(await screen.findByText("Failed to copy")).toBeInTheDocument();
	});

	it("passes the button look and state through to Button", () => {
		render(
			<CopyButton
				text="hello"
				disabled
				size="sm"
				variant="ghost"
				title="Copy all"
			/>,
		);
		const button = screen.getByRole("button", { name: "Copy" });

		expect(button).toBeDisabled();
		expect(button).toHaveAttribute("title", "Copy all");
		expect(button.className).toBe(buttonClasses("ghost", "sm"));
	});

	it("a throwing onCopied does not turn a done copy into a failure", async () => {
		Object.assign(navigator, {
			clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
		});
		const onCopied = vi.fn(() => {
			throw new Error("callback bug");
		});
		const reported: unknown[] = [];
		const onRejection = (reason: unknown) => reported.push(reason);
		process.on("unhandledRejection", onRejection);
		try {
			render(<CopyButton text="hello" onCopied={onCopied} />);
			fireEvent.click(screen.getByRole("button"));

			expect(await screen.findByText("Copied!")).toBeInTheDocument();
			expect(onCopied).toHaveBeenCalledOnce();
			await waitFor(() => expect(reported).toHaveLength(1));
		} finally {
			process.off("unhandledRejection", onRejection);
		}
	});

	it("does nothing after unmount when the write settles late", async () => {
		vi.useFakeTimers();
		try {
			let finish = () => {};
			const pending = new Promise<void>((resolve) => {
				finish = resolve;
			});
			Object.assign(navigator, {
				clipboard: { writeText: vi.fn(() => pending) },
			});
			const onCopied = vi.fn();
			const { unmount } = render(
				<CopyButton text="hello" onCopied={onCopied} />,
			);
			fireEvent.click(screen.getByRole("button"));

			unmount();
			await act(async () => finish());

			expect(onCopied).not.toHaveBeenCalled();
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it("has aria-live for accessibility", () => {
		render(<CopyButton text="hello" />);
		expect(screen.getByRole("button")).toHaveAttribute("aria-live", "polite");
	});
});
