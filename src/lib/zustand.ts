import {
	create,
	type StateCreator,
	type StoreApi,
	type UseBoundStore,
} from "zustand";
import { devtools } from "zustand/middleware";

/**
 * In-memory store with Redux DevTools (under `name`) in dev builds only. Nothing is persisted: the
 * session lives in httpOnly cookies and the theme writes its own key, so no store state ever lands in
 * localStorage. The `DEV` check is replaced at build time, so production bundles carry no DevTools code.
 */
export function createStore<T>(
	name: string,
	init: StateCreator<T, [], []>,
): UseBoundStore<StoreApi<T>> {
	if (!import.meta.env.DEV) {
		return create<T>()(init);
	}
	return create<T>()(devtools(init, { name }));
}
