/**
 * Checks the production build (CI step «Check build output», after the build):
 *   npm run build && npm run check:build
 * Optional arguments: the `dist` folder and the `vercel.json` to read (defaults: this repo's).
 * Run it with the same `VITE_SENTRY_DSN` as the build: with one set, the error SDK must be there.
 * Prints one line per problem and exits 1 when there is any. Rules: `scripts/buildChecks.ts`.
 */
import path from "node:path";
import { checkBuild } from "./buildChecks.ts";

const root = path.resolve(import.meta.dirname, "..");
const [
	distDir = path.join(root, "dist"),
	vercelJson = path.join(root, "vercel.json"),
] = process.argv.slice(2);

const { problems, files } = checkBuild(distDir, vercelJson, {
	expectSdk: Boolean(process.env.VITE_SENTRY_DSN),
});
for (const problem of problems) process.stderr.write(`✗ ${problem}\n`);
if (problems.length > 0) process.exit(1);
process.stdout.write(`✓ build output checked (${files} files)\n`);
