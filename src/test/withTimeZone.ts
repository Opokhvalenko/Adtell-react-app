/**
 * Runs `run` with the process in `zone` (e.g. "Europe/Prague") and puts the zone back after,
 * also after an awaited render. Works because date formatters are built per call.
 * The zone is process-wide: never use it inside `it.concurrent`.
 */
export async function withTimeZone<T>(
	zone: string,
	run: () => T | Promise<T>,
): Promise<T> {
	const original = process.env.TZ;
	process.env.TZ = zone;
	try {
		return await run();
	} finally {
		// Assigning undefined would store the string "undefined"
		if (original === undefined) Reflect.deleteProperty(process.env, "TZ");
		else process.env.TZ = original;
	}
}
