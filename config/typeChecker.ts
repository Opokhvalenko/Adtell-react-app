/**
 * Options for `vite-plugin-checker`'s TypeScript checker.
 *
 * The root `tsconfig.json` is a solution file: `"files": []` plus `references`.
 * The plugin reads `tsconfig.json` by default and does not follow references, so it
 * checked zero files and always reported «Found 0 errors» (in dev and in `vite build`).
 * Point it at the app project instead; tests, e2e and the Node configs stay with
 * `tsc -b` in `npm run check`.
 *
 * A pure module: `vite.config.ts` passes it to `checker()`, and the unit test
 * parses the same tsconfig without loading Vite or its plugins.
 */
export const TYPE_CHECKER_OPTIONS = {
	typescript: { tsconfigPath: "tsconfig.app.json" },
} as const;
