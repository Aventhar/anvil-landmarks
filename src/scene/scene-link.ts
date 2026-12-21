/**
 * Naming one scene among several in a note. A scene block may have an `id`, and a link
 * names it after a #: `show: "[[Saltmarsh#harbor]]"`, `anv-landmark-on: "[[Saltmarsh#harbor]]"`.
 * A link without a # names the note's first scene, as it always has. Plain code, no
 * Obsidian.
 */

import { findSceneFences } from "./fences";
import { readSceneBlock } from "./read";

/** A link's note and the scene id after its #, "" for none: "[[Saltmarsh#harbor|Harbor]]" → Saltmarsh, harbor. */
export function sceneLinkParts(link: string): { note: string; scene: string } {
	const inner = link
		.trim()
		.replace(/^!?\[\[|\]\]$/g, "")
		.split("|")[0];
	const hash = inner.indexOf("#");
	if (hash < 0) return { note: inner.trim(), scene: "" };
	return { note: inner.slice(0, hash).trim(), scene: inner.slice(hash + 1).trim() };
}

/**
 * Which of a note's scenes a link names, by their ids in order: the one with the id
 * given, or the first for none. -1 when there's no such scene.
 */
export function sceneIndexFor(ids: string[], scene: string): number {
	if (!scene) return ids.length > 0 ? 0 : -1;
	return ids.indexOf(scene);
}

/** The key note landmarks on a scene are filed under: the note's path, with `#id` for a named scene. */
export function sceneKey(path: string, scene: string): string {
	return scene ? `${path}#${scene}` : path;
}

/**
 * The keys a scene's note landmarks may be filed under: the note's path for its first
 * scene (named by a link without a #), and `path#id` for a scene with an id.
 */
export function sceneKeys(path: string, first: boolean, id: string): string[] {
	const keys: string[] = [];
	if (first) keys.push(path);
	if (id) keys.push(sceneKey(path, id));
	return keys;
}

/**
 * Which block in a note's text is its first scene, counting every anvil-landmarks block:
 * a window before it isn't a scene, so a link without a # skips it. 0 when there's none.
 */
export function firstSceneIndex(text: string): number {
	return findSceneFences(text).find((fence) => readSceneBlock(fence.source).block?.kind === "scene")?.index ?? 0;
}
