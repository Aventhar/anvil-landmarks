import { fileURLToPath } from "url";
import { defineConfig } from "vitest/config";

// The plugin's pure logic runs in Node. Obsidian itself only exists inside the app,
// so the tests get a stand-in that provides the names the modules import.
export default defineConfig({
	resolve: {
		alias: { obsidian: fileURLToPath(new URL("./test/support/obsidian.ts", import.meta.url)) },
	},
	test: { include: ["test/**/*.test.ts"] },
});
