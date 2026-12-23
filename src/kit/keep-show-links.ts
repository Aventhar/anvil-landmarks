// Generated from anvil-kit 1.17.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * Windows follow the notes they show: `show:` lines rewritten when a note is renamed or
 * moved, which Obsidian doesn't do for links inside code blocks. The reading and
 * rewriting are show-links.ts.
 */

import { Plugin, TAbstractFile, TFile, debounce } from "obsidian";
import { processNote } from "./notes";
import { linkNamedPath, renameShowLinks } from "./show-links";

/** How long the vault must be still after a rename before windows are rewritten. */
const SETTLE_MS = 1000;

/**
 * Keep windows pointing at their notes: when a note is renamed or moved, every
 * window in the vault of these block languages that linked to it is written again
 * with a link to where it is now.
 *
 * Not at once: Obsidian is still updating its own links then, by places in the text
 * it read before the rename, and a window rewritten first would shift them. So
 * renames wait until the vault has been still (no rename, no change) for a moment.
 */
export function keepShowLinks(plugin: Plugin, languages: readonly string[]): void {
	const { app } = plugin;
	const hint = new RegExp(`(?:\`{3,}|~{3,})\\s*(?:${languages.join("|")})\\s*$`, "im");
	const waiting: Array<{ moved: TFile; oldPath: string }> = [];
	const rewrite = async (moved: TFile, oldPath: string): Promise<void> => {
		for (const file of app.vault.getMarkdownFiles()) {
			const text = await app.vault.cachedRead(file);
			if (!hint.test(text) || !/^\s*show\s*:/im.test(text)) continue;
			const rename = (note: string): string | null => {
				if (!linkNamedPath(note, oldPath)) return null;
				// Still a link to another note: it wasn't this one's.
				const now = app.metadataCache.getFirstLinkpathDest(note, file.path);
				if (now && now !== moved) return null;
				return app.metadataCache.fileToLinktext(moved, file.path, true);
			};
			if (renameShowLinks(text, languages, rename) === null) continue;
			await processNote(app, file, (current) => renameShowLinks(current, languages, rename) ?? current);
		}
	};
	const settled = debounce(
		() => {
			void (async () => {
				for (const { moved, oldPath } of waiting.splice(0)) await rewrite(moved, oldPath);
			})();
		},
		SETTLE_MS,
		true
	);
	plugin.registerEvent(
		app.vault.on("rename", (moved: TAbstractFile, oldPath: string) => {
			if (!(moved instanceof TFile) || moved.extension !== "md") return;
			waiting.push({ moved, oldPath });
			settled();
		})
	);
	plugin.registerEvent(app.vault.on("modify", () => waiting.length > 0 && settled()));
}
