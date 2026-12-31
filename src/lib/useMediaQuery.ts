import { useCallback, useSyncExternalStore } from "react";

/** Below Tailwind's `sm`: a phone. */
export const PHONE_QUERY = "(width < 40rem)";

/** Whether a CSS media query matches now; re-renders when it flips. False without `window`. */
export function useMediaQuery(query: string): boolean {
	const subscribe = useCallback(
		(onChange: () => void) => {
			const mq = window.matchMedia?.(query);
			mq?.addEventListener("change", onChange);
			return () => mq?.removeEventListener("change", onChange);
		},
		[query],
	);
	return useSyncExternalStore(
		subscribe,
		() => window.matchMedia?.(query).matches ?? false,
		() => false,
	);
}
