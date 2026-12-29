import { act } from "@testing-library/react";
import { vi } from "vitest";

type Watcher = { target: Element; notify: () => void };

/**
 * jsdom has no layout: a test sets the width of the box and of its content, and says which element
 * changed its size. Only observers of that element hear about it, as in a browser.
 */
export function stubBoxWidths(boxWidth: number) {
	let contentWidth = boxWidth;
	const watchers = new Set<Watcher>();

	class ManualResizeObserver implements ResizeObserver {
		private readonly own = new Set<Watcher>();
		private readonly callback: ResizeObserverCallback;
		constructor(callback: ResizeObserverCallback) {
			this.callback = callback;
		}
		/** Reports once at the start, as the real one does. */
		observe(target: Element) {
			const watcher = { target, notify: () => this.callback([], this) };
			this.own.add(watcher);
			watchers.add(watcher);
			watcher.notify();
		}
		unobserve(target: Element) {
			for (const watcher of this.own) {
				if (watcher.target === target) this.drop(watcher);
			}
		}
		disconnect() {
			for (const watcher of this.own) this.drop(watcher);
		}
		private drop(watcher: Watcher) {
			this.own.delete(watcher);
			watchers.delete(watcher);
		}
	}

	vi.stubGlobal("ResizeObserver", ManualResizeObserver);
	vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(boxWidth);
	vi.spyOn(Element.prototype, "scrollWidth", "get").mockImplementation(
		() => contentWidth,
	);

	return {
		/** The next measurement sees this width; nobody is told. */
		setContentWidth(width: number) {
			contentWidth = width;
		},
		/** The content gets this width and the elements that match the selector report a new size. */
		resize(width: number, selector: string) {
			contentWidth = width;
			act(() => {
				for (const { target, notify } of [...watchers]) {
					if (target.matches(selector)) notify();
				}
			});
		},
		watcherCount: () => watchers.size,
	};
}
