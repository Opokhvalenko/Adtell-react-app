import { afterEach, describe, expect, it, type Mock, vi } from "vitest";
import type { StoreApi, UseBoundStore } from "zustand";

type Counter = { count: number; inc: () => void };

const STORE_NAME = "test-counter";

type DevtoolsConnection = {
	init: Mock;
	send: Mock;
	subscribe: Mock;
	unsubscribe: Mock;
};

function fakeDevtools(): Mock<() => DevtoolsConnection> {
	const connect = vi.fn(
		(): DevtoolsConnection => ({
			init: vi.fn(),
			send: vi.fn(),
			subscribe: vi.fn(() => () => {}),
			unsubscribe: vi.fn(),
		}),
	);
	vi.stubGlobal("__REDUX_DEVTOOLS_EXTENSION__", { connect });
	return connect;
}

async function makeCounter(): Promise<UseBoundStore<StoreApi<Counter>>> {
	vi.resetModules();
	const { createStore } = await import("./zustand");
	return createStore<Counter>(STORE_NAME, (set) => ({
		count: 0,
		inc: () => set((s) => ({ count: s.count + 1 })),
	}));
}

describe("createStore", () => {
	afterEach(() => {
		window.localStorage.clear();
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	});

	it.each([true, false])(
		"keeps state in memory only, nothing in localStorage (DEV=%s)",
		async (dev) => {
			vi.stubEnv("DEV", dev);
			fakeDevtools();
			const useCounter = await makeCounter();

			useCounter.getState().inc();

			expect(useCounter.getState().count).toBe(1);
			expect(window.localStorage.getItem(STORE_NAME)).toBeNull();
			expect(window.localStorage.length).toBe(0);
		},
	);

	it("connects to Redux DevTools under the store name in dev builds", async () => {
		vi.stubEnv("DEV", true);
		const connect = fakeDevtools();

		await makeCounter();

		expect(connect).toHaveBeenCalledWith(
			expect.objectContaining({ name: STORE_NAME }),
		);
	});

	it("never touches Redux DevTools in production builds and still works", async () => {
		vi.stubEnv("DEV", false);
		const connect = fakeDevtools();

		const useCounter = await makeCounter();
		useCounter.getState().inc();

		expect(connect).not.toHaveBeenCalled();
		expect(useCounter.getState().count).toBe(1);
	});
});
