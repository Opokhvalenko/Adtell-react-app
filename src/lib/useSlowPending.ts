import { useEffect, useState } from "react";
import { COLD_START_HINT_MS } from "@/config/timing";

/** True once `pending` has stayed true for `ms`; false again as soon as it settles. */
export function useSlowPending(
	pending: boolean,
	ms = COLD_START_HINT_MS,
): boolean {
	const [slow, setSlow] = useState(false);

	useEffect(() => {
		if (!pending) return;
		const timer = setTimeout(() => setSlow(true), ms);
		return () => {
			clearTimeout(timer);
			setSlow(false);
		};
	}, [pending, ms]);

	return pending && slow;
}
