/**
 * Before / after: two sides of a scene, with a divider dragged across them. Each side
 * is a view, a layer, or the picture alone; the picture is under both, and landmarks
 * and frames are over both. Plain code, no Obsidian, so it's tested on its own.
 */

import { Layer, Scene } from "../scene/types";
import { applyView, unviewed } from "../scene/view-settings";

export type CompareSide = { kind: "view"; name: string } | { kind: "layer"; name: string } | { kind: "picture" };

/** The two sides as written in a block: `compare: Old map | New map`. */
export interface CompareSpec {
	left: string;
	right: string;
}

/** What a side is called where it's chosen, and what `compare:` writes for it. */
export const PICTURE_ALONE = "The picture alone";

export function sideName(side: CompareSide): string {
	return side.kind === "picture" ? PICTURE_ALONE : side.name;
}

export const sameSide = (a: CompareSide, b: CompareSide): boolean => a.kind === b.kind && sideName(a) === sideName(b);

/** "Old map | New map" → the two names, or null when it isn't two names with a bar between. */
export function readCompareText(value: unknown): CompareSpec | null {
	const text = typeof value === "string" ? value : "";
	const parts = text.split("|").map((p) => p.trim());
	return parts.length === 2 && parts[0] && parts[1] ? { left: parts[0], right: parts[1] } : null;
}

export const compareText = (spec: CompareSpec): string => `${spec.left} | ${spec.right}`;

/** What a scene can compare: its views, its layers, and the picture alone. */
export function compareChoices(scene: Scene): CompareSide[] {
	const views: CompareSide[] = Object.keys(scene.views).map((name) => ({ kind: "view", name }));
	const layers: CompareSide[] = [...scene.layers]
		.reverse()
		.map((l) => ({ kind: "layer", name: l.name }));
	return [...views, ...layers, { kind: "picture" }];
}

/** A side by name: a view first, then a layer, then "picture" or "The picture alone", case aside. */
export function findSide(scene: Scene, name: string): CompareSide | null {
	const wanted = name.trim().toLowerCase();
	if (!wanted) return null;
	const view = Object.keys(scene.views).find((v) => v.toLowerCase() === wanted);
	if (view !== undefined) return { kind: "view", name: view };
	const layer = scene.layers.find((l) => l.name.toLowerCase() === wanted);
	if (layer) return { kind: "layer", name: layer.name };
	return wanted === "picture" || wanted === PICTURE_ALONE.toLowerCase() ? { kind: "picture" } : null;
}

/** The sides a comparison opens on, unless it says: the first two choices. */
export function defaultSides(scene: Scene): [CompareSide, CompareSide] {
	const choices = compareChoices(scene);
	return [choices[0], choices[1] ?? choices[0]];
}

/**
 * The layers one side shows, as copies with their hidden flags set. A view shows its
 * own layers, with its own settings. A layer shows what's shown now with it on, and the
 * other side's layer off, so two layers compare on the same ground. The picture alone
 * shows no layers. `base` is the scene without any view's settings, when `scene` is a
 * copy that's lost track of it.
 */
export function sideLayers(scene: Scene, side: CompareSide, other: CompareSide, base = unviewed(scene)): Layer[] {
	const layers = side.kind === "view" ? applyView(base, side.name).layers : scene.layers;
	return layers.map((layer) => {
		let hidden = layer.hidden;
		if (side.kind === "picture") hidden = true;
		else if (side.kind === "view") hidden = !(scene.views[side.name] ?? []).includes(layer.name);
		else if (layer.name === side.name) hidden = false;
		else if (other.kind === "layer" && layer.name === other.name) hidden = true;
		return hidden === layer.hidden ? layer : { ...layer, hidden };
	});
}

/** The divider's place, as a share of the view's width, kept off the very edges. */
export const clampDivider = (at: number): number => Math.min(0.98, Math.max(0.02, at));

/**
 * Where the divider falls on the picture, in its pixels: what the left side is clipped
 * to, and the right side clipped from.
 */
export function dividerOnPicture(at: number, viewWidth: number, camera: { x: number; zoom: number }): number {
	return (at * viewWidth - camera.x) / camera.zoom;
}
