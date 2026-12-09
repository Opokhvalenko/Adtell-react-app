/**
 * Settings of the manual browser scripts. There is no default address: a script run without
 * one stops with its usage text instead of sending requests to the production site. Only the
 * origin of the URL is used.
 */
export function requiredUrl(
	name: "BASE_URL" | "API_URL",
	usage: string,
): string {
	const value = process.env[name];
	if (!value) {
		process.stderr.write(`Set ${name}.\n\n${usage}\n`);
		process.exit(2);
	}
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		process.stderr.write(`${name} is not a URL: ${value}\n\n${usage}\n`);
		process.exit(2);
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		process.stderr.write(
			`${name} must be http or https: ${value}\n\n${usage}\n`,
		);
		process.exit(2);
	}
	// Only the origin is used: the scripts add their own paths
	return url.origin;
}
