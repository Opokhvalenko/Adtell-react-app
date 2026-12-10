/**
 * Checks the production build (CI step «Check build output», after the build):
 *   npm run build && npm run check:build
 * Optional arguments: the `dist` folder and the `vercel.json` to read (defaults: this repo's).
 * Prints one line per problem and exits 1 when there is any. Rules: `scripts/buildChecks.ts`.
 */
import path from "node:path";
import { checkBuild } from "./buildChecks.ts";

const root = path.resolve(import.meta.dirname, "..");
const [
	distDir = path.join(root, "dist"),
	vercelJson = path.join(root, "vercel.json"),
] = process.argv.slice(2);

const { problems, files } = checkBuild(distDir, vercelJson);
for (const problem of problems) process.stderr.write(`✗ ${problem}\n`);
if (problems.length > 0) process.exit(1);
process.stdout.write(`✓ build output checked (${files} files)\n`);
