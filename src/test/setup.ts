import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// How long findBy* / waitFor keep looking. The library default (1000 ms) leaves little room for
// the first page render in a file on a busy machine (pre-push, CI with coverage): measured at
// 0.5-0.7 s under load. Kept below the Vitest test timeout (setup.test.ts checks this), so a real
// failure usually still reports which element was missing, not a bare "Test timed out".
const ASYNC_UTIL_TIMEOUT_MS = 3000;
configure({ asyncUtilTimeout: ASYNC_UTIL_TIMEOUT_MS });

// Literal times in tests ("5 Oct 2025, 20:04") read the same on every machine: dates are shown
// in the visitor's zone. A test for another zone uses `withTimeZone`. This needs the forks pool
// (Vitest's default): under `pool: "threads"` it would not reach the process and silently stop working
process.env.TZ = "UTC";

class MockIntersectionObserver implements IntersectionObserver {
	readonly root: Element | Document | null = null;
	readonly rootMargin = "0px";
	readonly thresholds: ReadonlyArray<number> = [];

	constructor(
		_callback: IntersectionObserverCallback,
		_options?: IntersectionObserverInit,
	) {
		void _callback;
		void _options;
	}

	observe(_target: Element): void {
		void _target;
	}
	unobserve(_target: Element): void {
		void _target;
	}
	disconnect(): void {}
	takeRecords(): IntersectionObserverEntry[] {
		return [];
	}
}

class MockResizeObserver implements ResizeObserver {
	constructor(_callback: ResizeObserverCallback) {
		void _callback;
	}
	observe(_target: Element): void {
		void _target;
	}
	unobserve(_target: Element): void {
		void _target;
	}
	disconnect(): void {}
}

function mockMatchMedia(query: string): MediaQueryList {
	const mql: MediaQueryList = {
		matches: false,
		media: query,
		onchange: null,
		addListener() {},
		removeListener() {},
		addEventListener() {},
		removeEventListener() {},
		dispatchEvent(): boolean {
			return false;
		},
	};
	return mql;
}

const g = globalThis as Window & typeof globalThis;

g.IntersectionObserver = MockIntersectionObserver;

// jsdom only prints «Not implemented» here; the router scrolls on every page change
g.scrollTo = () => {};
// jsdom has no layout and no such method; what it does to a page is checked in e2e
if (typeof Element !== "undefined") {
	Element.prototype.scrollIntoView = () => {};
}

if (typeof g.ResizeObserver === "undefined") {
	g.ResizeObserver = MockResizeObserver;
}

if (typeof g.matchMedia === "undefined") {
	g.matchMedia = mockMatchMedia;
}
