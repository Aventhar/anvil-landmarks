/**
 * Finding a scene's picture in the vault. Written as a name, a path, or a link
 * ("[[map.png]]", "![[map.png|300]]"), resolved as Obsidian resolves links, so a
 * name alone finds the file wherever it is.
 */

import { App, TFile } from "obsidian";

/** The link target in what was written: brackets, an embed's "!" and "|…" removed. */
export function pictureTarget(written: string): string {
	let target = written.trim();
	const link = /^!?\[\[([^\]]*)\]\]$/.exec(target);
	if (link) target = link[1];
	const bar = target.indexOf("|");
	if (bar >= 0) target = target.slice(0, bar);
	return target.trim();
}

/** The picture's file, or null if nothing in the vault matches. */
export function findPicture(app: App, written: string, sourcePath: string): TFile | null {
	const target = pictureTarget(written);
	if (!target) return null;
	return app.metadataCache.getFirstLinkpathDest(target, sourcePath) ?? app.vault.getFileByPath(target);
}
