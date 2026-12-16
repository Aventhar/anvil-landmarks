// Obsidian's own lint rules, the ones its community plugin review runs.
import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";
import { builtinModules } from "node:module";

export default defineConfig([
	// Build output and Node scripts, not plugin code.
	globalIgnores([
		"node_modules",
		"main.js",
		"esbuild.config.mjs",
		"version-bump.mjs",
		"vitest.config.mjs",
		"stylelint.config.mjs",
		"scripts",
	]),
	...obsidianmd.configs.recommended,
	{
		languageOptions: {
			parserOptions: {
				projectService: { allowDefaultProject: ["eslint.config.mjs"] },
			},
		},
	},
	// The review has no Node types, so anything typed from Node or Electron, even a
	// type-only import, comes out as a warning there. Plugin code uses neither.
	{
		files: ["main.ts", "src/**/*.ts"],
		rules: {
			"@typescript-eslint/no-restricted-imports": [
				"error",
				{
					paths: [...builtinModules, ...builtinModules.map((m) => `node:${m}`), "electron"].map((name) => ({
						name,
						message: "Node and Electron aren't available on mobile, and the community review can't type them.",
					})),
				},
			],
		},
	},
]);
