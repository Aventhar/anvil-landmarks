// The sample files a build carries the fingerprints of: every file under
// examples/Anvil-Landmarks Examples, with its SHA-256, in a fixed order. Read from the
// source, so the same source always builds the same main.js, and the plugin can
// refuse a download that isn't the file this version was built with.

import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const SAMPLES_ROOT = "Anvil-Landmarks Examples";

/** [path from examples/, SHA-256 in hex], sorted by path. Hidden files are left out. */
export function sampleFiles(examplesDir = "examples") {
	const files = [];
	const walk = (rel) => {
		for (const entry of readdirSync(join(examplesDir, rel), { withFileTypes: true })) {
			if (entry.name.startsWith(".")) continue;
			const path = `${rel}/${entry.name}`;
			if (entry.isDirectory()) walk(path);
			else if (entry.isFile()) {
				files.push([path, createHash("sha256").update(readFileSync(join(examplesDir, path))).digest("hex")]);
			}
		}
	};
	walk(SAMPLES_ROOT);
	// By code unit, not locale: the same order on every machine.
	return files.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}
