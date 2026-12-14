/**
 * React Hook Form's `setFocus` focuses in a timeout. Wait one so a «focus did not move»
 * check is not true only because it ran too early.
 */
export function focusTick(): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve);
	});
}
