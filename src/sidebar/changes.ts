/**
 * The scene sidebar's changes, worked out on a note's text: read the block fresh,
 * change it, write it back. A block with parts that couldn't be read is left alone, as
 * writing it would drop them. Undo puts a block back as it was, if nothing has changed
 * it since. Plain code, no Obsidian, so it's tested on its own.
 */

import { findSceneFences } from "../scene/fences";
import { readSceneBlock } from "../scene/read";
import { Layer, Scene } from "../scene/types";
import { replaceFence, writeScene } from "../scene/write";
import { changeViewed } from "../scene/view-settings";

/** A change made, to undo: the block's text before and after it. */
export interface Change {
	label: string;
	path: string;
	index: number;
	before: string;
	after: string;
}

const normal = (source: string): string => source.replace(/^\s*\n|\s+$/g, "");

/** The note's text with a scene changed, or why it can't be. */
export function changeScene(
	text: string,
	index: number,
	change: (scene: Scene) => void,
	/** Change the scene's own settings, even while a view is shown: see view-settings.ts. */
	allViews = false
): { text: string; before: string; after: string } | { problem: string } {
	const fence = findSceneFences(text)[index];
	if (!fence) return { problem: "The scene isn't in the note anymore." };
	const { block, problems } = readSceneBlock(fence.source);
	if (block?.kind !== "scene") return { problem: "This block isn't a scene of its own." };
	if (problems.length) {
		return { problem: "The scene has parts that can't be read, which a change from here would drop. Fix them in the note, or in the scene editor, first." };
	}
	// While a view is shown, settings changed are that view's own.
	const after = writeScene(changeViewed(block, change, allViews));
	if (normal(after) === normal(fence.source)) return { text, before: fence.source, after: fence.source };
	return { text: replaceFence(text, fence, after), before: fence.source, after };
}

/** The note's text with a change undone, or why it can't be: the block has changed since. */
export function undoChange(text: string, change: Change): { text: string } | { problem: string } {
	const fences = findSceneFences(text);
	const fence = [fences[change.index], ...fences].find((f) => f && normal(f.source) === normal(change.after));
	if (!fence) return { problem: `The scene has changed since "${change.label}", so it can't be undone from here.` };
	return { text: replaceFence(text, fence, change.before) };
}

/** A copy of layers, sharing nothing, for the default view. */
export function copyLayers(layers: Layer[]): Layer[] {
	return JSON.parse(JSON.stringify(layers)) as Layer[];
}

/**
 * Shows the layers a view names and hides the rest, leaving frames as they are; and,
 * for a view that chooses its overlays, the same for overlays. False when the scene has no such view.
 */
export function showView(scene: Scene, view: string): boolean {
	const names = scene.views[view];
	if (!names) return false;
	for (const layer of scene.layers) layer.hidden = !names.includes(layer.name);
	const overlays = scene.viewOverlays[view];
	if (overlays) for (const overlay of scene.overlays) overlay.hidden = !overlays.includes(overlay.name);
	scene.shownView = view;
	return true;
}

/**
 * Back to the default view: the layers as they were set, keeping any added since (a
 * grid, say) after them, hidden, so nothing is lost by going back.
 */
export function revertToDefault(scene: Scene): void {
	if (!scene.defaultLayers) return;
	const defaults = copyLayers(scene.defaultLayers);
	const added = scene.layers.filter((l) => !defaults.some((d) => d.name === l.name)).map((l) => ({ ...l, hidden: true }));
	scene.layers = [...defaults, ...added];
}
