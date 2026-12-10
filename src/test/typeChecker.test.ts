// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";
import { TYPE_CHECKER_OPTIONS } from "../../config/typeChecker.ts";

const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** Files the checker's tsconfig compiles, as POSIX paths. */
function checkerFiles(): string[] {
	const configPath = join(
		REPO_ROOT,
		TYPE_CHECKER_OPTIONS.typescript.tsconfigPath,
	);
	const parsed = ts.getParsedCommandLineOfConfigFile(
		configPath,
		{},
		{
			...ts.sys,
			onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
				throw new Error(
					ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"),
				);
			},
		},
	);
	if (!parsed) throw new Error(`Cannot read ${configPath}`);
	expect(parsed.errors).toEqual([]);
	return parsed.fileNames.map((file) => file.replaceAll("\\", "/"));
}

describe("dev type checker config", () => {
	let files: string[] = [];

	beforeAll(() => {
		files = checkerFiles();
	});

	it("checks the app source and the ad modules", () => {
		expect(files.some((file) => file.endsWith("/src/main.tsx"))).toBe(true);
		expect(
			files.some((file) => file.endsWith("/modules/prebid.auction.js")),
		).toBe(true);
	});

	it("leaves test files out, so vitest globals cause no dev-only errors", () => {
		const testFiles = files.filter(
			(file) => /\.(test|spec)\./.test(file) || file.includes("/src/test/"),
		);

		expect(testFiles).toEqual([]);
	});

	it("is the config vite.config.ts passes to the checker", () => {
		const viteConfig = readFileSync(join(REPO_ROOT, "vite.config.ts"), "utf8");

		expect(viteConfig).toMatch(
			/^import \{ TYPE_CHECKER_OPTIONS \} from "\.\/config\/typeChecker\.ts";$/m,
		);
		expect(viteConfig).toMatch(/^\s*checker\(TYPE_CHECKER_OPTIONS\),?\s*$/m);
		expect(viteConfig).not.toMatch(/checker\(\s*\{\s*typescript:\s*true/);
	});
});
