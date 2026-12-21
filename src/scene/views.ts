/**
 * Named views, edited: saved from what's shown, renamed, deleted, and the layers and
 * overlays each one shows switched on and off. Shared by the scene editor and the scene
 * sidebar. Plain code, no Obsidian, so it's tested on its own.
 *
 * A view names the layers it shows. One that chooses its overlays too (written the long
 * way, `{ layers, overlays }`) names those in `viewOverlays`; one that doesn't leaves the
 * overlays as they are when it's shown.
 */

import { Scene } from "./types";

/** The layers shown now that views choose, by name, in the scene's order. */
function shownLayers(scene: Scene): string[] {
	return scene.layers.filter((l) => !l.hidden).map((l) => l.name);
}

/** The overlays shown now, by name, in the scene's order. */
function shownOverlays(scene: Scene): string[] {
	return scene.overlays.filter((o) => !o.hidden).map((o) => o.name);
}

const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && a.every((n) => b.includes(n));

/**
 * The view that shows just what's shown now, or "" for none: its layers, and its
 * overlays if it chooses them.
 */
export function shownView(scene: Scene): string {
	const layers = shownLayers(scene);
	const overlays = shownOverlays(scene);
	const matches = (name: string): boolean => {
		const names = scene.views[name];
		if (!names || !sameSet(names.filter((n) => scene.layers.some((l) => l.name === n)), layers)) return false;
		const chosen = scene.viewOverlays[name];
		return !chosen || sameSet(chosen.filter((n) => scene.overlays.some((o) => o.name === n)), overlays);
	};
	// The view last shown, while what's shown is still its: two views can show the same layers.
	if (scene.shownView && matches(scene.shownView)) return scene.shownView;
	return Object.keys(scene.views).find(matches) ?? "";
}

/** A name no view has yet: "View", then "View 2" and on. */
export function freeViewName(scene: Scene, base = "View"): string {
	let name = base;
	for (let n = 2; name in scene.views; n++) name = `${base} ${n}`;
	return name;
}

/**
 * Saves what's shown as a view: the layers shown, and, when the scene has overlays, the
 * overlays shown too. A view by that name already is changed where it stands in the list.
 * False, changing nothing, for an empty name.
 */
export function saveView(scene: Scene, name: string): boolean {
	const view = name.trim();
	if (!view) return false;
	scene.views[view] = shownLayers(scene);
	if (scene.overlays.length) scene.viewOverlays[view] = shownOverlays(scene);
	else delete scene.viewOverlays[view];
	// Saved from another view shown, it starts with that view's own settings.
	const from = scene.shownView && scene.shownView !== view ? scene.viewSettings?.[scene.shownView] : undefined;
	if (from && shownView(scene) === scene.shownView) (scene.viewSettings ??= {})[view] = JSON.parse(JSON.stringify(from)) as typeof from;
	scene.shownView = view;
	return true;
}

/**
 * Renames a view, keeping its place in the list. False, changing nothing, for an empty
 * name, one another view has, or a view that isn't there.
 */
export function renameView(scene: Scene, old: string, name: string): boolean {
	const next = name.trim();
	if (!(old in scene.views) || !next || (next !== old && next in scene.views)) return false;
	if (next === old) return true;
	const views: Record<string, string[]> = {};
	for (const [view, names] of Object.entries(scene.views)) views[view === old ? next : view] = names;
	scene.views = views;
	if (old in scene.viewOverlays) {
		scene.viewOverlays[next] = scene.viewOverlays[old];
		delete scene.viewOverlays[old];
	}
	if (scene.viewSettings && old in scene.viewSettings) {
		scene.viewSettings[next] = scene.viewSettings[old];
		delete scene.viewSettings[old];
	}
	if (scene.shownView === old) scene.shownView = next;
	// In the editor, the view being edited, and the scene as it was, follow the new name.
	if (scene.editing?.view === old) {
		scene.editing.view = next;
		renameView(scene.editing.base, old, next);
	}
	return true;
}

/** Deletes a view. Its layers and overlays stay as they are. */
export function deleteView(scene: Scene, name: string): void {
	delete scene.views[name];
	delete scene.viewOverlays[name];
	delete scene.viewSettings?.[name];
	if (scene.shownView === name) delete scene.shownView;
}

/** Puts a layer in a view or takes it out, keeping the view's layers in the scene's order. */
export function setViewLayer(scene: Scene, view: string, layer: string, on: boolean): void {
	const names = scene.views[view];
	if (!names) return;
	const next = new Set(names);
	if (on) next.add(layer);
	else next.delete(layer);
	// Names the scene doesn't have (yet) stay, after the ones it does.
	scene.views[view] = [...scene.layers.map((l) => l.name).filter((n) => next.has(n)), ...names.filter((n) => next.has(n) && !scene.layers.some((l) => l.name === n))];
}

/**
 * Whether a view chooses its overlays. Turned on, it starts with the overlays shown now;
 * turned off, it leaves overlays as they are when it's shown.
 */
export function setViewChoosesOverlays(scene: Scene, view: string, on: boolean): void {
	if (!(view in scene.views)) return;
	if (on) scene.viewOverlays[view] ??= shownOverlays(scene);
	else delete scene.viewOverlays[view];
}

/** Puts an overlay in a view that chooses its overlays, or takes it out. */
export function setViewOverlay(scene: Scene, view: string, overlay: string, on: boolean): void {
	const names = scene.viewOverlays[view];
	if (!names) return;
	const next = new Set(names);
	if (on) next.add(overlay);
	else next.delete(overlay);
	scene.viewOverlays[view] = [...scene.overlays.map((o) => o.name).filter((n) => next.has(n)), ...names.filter((n) => next.has(n) && !scene.overlays.some((o) => o.name === n))];
}
