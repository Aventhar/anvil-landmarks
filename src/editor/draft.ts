/**
 * The scene editor's working copy and the edits that need more than one change to
 * stay consistent: renaming a layer renames it everywhere it's named, deleting one
 * leaves nothing pointing at it. Plus the undo history and how things are named in
 * the tree. Plain code, no Obsidian, so it's tested on its own.
 */

import { BlockLandmark, Layer, Point, Scene } from "../scene/types";
import { writeScene } from "../scene/write";

/** What the Selected pane shows. */
export type Selection = { kind: "scene" } | { kind: "layer"; index: number } | { kind: "landmark"; index: number };

/** A deep copy, so the draft never shares anything with what was read or saved. */
export function copyScene(scene: Scene): Scene {
	return JSON.parse(JSON.stringify(scene)) as Scene;
}

/** Whether two scenes would be written the same: what Save would change. */
export function sameScene(a: Scene, b: Scene): boolean {
	return writeScene(a) === writeScene(b);
}

/** A selection that still points at something, falling back to the scene. */
export function validSelection(scene: Scene, selection: Selection): Selection {
	if (selection.kind === "layer" && !scene.layers[selection.index]) return { kind: "scene" };
	if (selection.kind === "landmark" && !scene.landmarks[selection.index]) return { kind: "scene" };
	return selection;
}

/** How a landmark is named in the tree: its label, or what it is. */
export function landmarkName(landmark: BlockLandmark): string {
	if (landmark.label) return landmark.label;
	const { shape } = landmark;
	if (shape.kind === "point") return `Point at ${Math.round(shape.at.x)}, ${Math.round(shape.at.y)}`;
	return shape.kind === "area" ? `Area of ${shape.points.length} points` : `Path of ${shape.points.length} points`;
}

/** The icon the tree shows for a landmark's shape. */
export function shapeIcon(landmark: BlockLandmark): string {
	return landmark.shape.kind === "point" ? "map-pin" : landmark.shape.kind === "area" ? "pentagon" : "spline";
}

export function layerIcon(layer: Layer): string {
	return layer.content.kind === "image" ? "image" : layer.content.kind === "drawing" ? "pen-tool" : "folder";
}

/**
 * The landmarks as the tree lists them: those on the picture itself first, then each
 * layer's, in stacking order. Indexes are into scene.landmarks.
 */
export function landmarkGroups(scene: Scene): Array<{ layer: string; indexes: number[] }> {
	const groups = [{ layer: "", indexes: [] as number[] }, ...scene.layers.map((l) => ({ layer: l.name, indexes: [] as number[] }))];
	scene.landmarks.forEach((landmark, index) => {
		(groups.find((g) => g.layer === landmark.layer) ?? groups[0]).indexes.push(index);
	});
	return groups.filter((g) => g.indexes.length > 0);
}

/**
 * Renames a layer, and the name everywhere it's used: its landmarks and the views.
 * Returns false, changing nothing, for an empty name or one another layer has.
 */
export function renameLayer(scene: Scene, index: number, name: string): boolean {
	const layer = scene.layers[index];
	const next = name.trim();
	if (!layer || !next || scene.layers.some((l, i) => i !== index && l.name === next)) return false;
	const old = layer.name;
	layer.name = next;
	for (const landmark of scene.landmarks) if (landmark.layer === old) landmark.layer = next;
	for (const view of Object.keys(scene.views)) scene.views[view] = scene.views[view].map((n) => (n === old ? next : n));
	return true;
}

/**
 * Deletes a layer. Its landmarks stay, on the picture itself, and the views stop
 * naming it: deleting a layer never deletes the places marked on it.
 */
export function deleteLayer(scene: Scene, index: number): void {
	const layer = scene.layers[index];
	if (!layer) return;
	scene.layers.splice(index, 1);
	for (const landmark of scene.landmarks) if (landmark.layer === layer.name) landmark.layer = "";
	for (const view of Object.keys(scene.views)) scene.views[view] = scene.views[view].filter((n) => n !== layer.name);
}

/** Moves a layer up (-1) or down (+1) the stack. False when it can't go further. */
export function moveLayer(scene: Scene, index: number, by: -1 | 1): boolean {
	const to = index + by;
	if (!scene.layers[index] || to < 0 || to >= scene.layers.length) return false;
	const [layer] = scene.layers.splice(index, 1);
	scene.layers.splice(to, 0, layer);
	return true;
}

/** Adds a point landmark, with nothing but its place, and returns its index. */
export function addPoint(scene: Scene, at: Point, layer = ""): number {
	scene.landmarks.push({
		shape: { kind: "point", at: { x: at.x, y: at.y } },
		label: "",
		aliases: [],
		link: "",
		icon: null,
		layer: scene.layers.some((l) => l.name === layer) ? layer : "",
		id: "",
	});
	return scene.landmarks.length - 1;
}

/** Moves a point landmark. False, changing nothing, for one that isn't a point or is already there. */
export function movePoint(scene: Scene, index: number, at: Point): boolean {
	const shape = scene.landmarks[index]?.shape;
	if (shape?.kind !== "point" || (shape.at.x === at.x && shape.at.y === at.y)) return false;
	shape.at = { x: at.x, y: at.y };
	return true;
}

/** Edits closer together than this merge into one undo step: a word typed, a slider dragged. */
export const COALESCE_MS = 600;
/** Bounds memory; each step is a full copy of the scene. */
export const MAX_HISTORY = 100;

/**
 * Undo and redo as whole-scene snapshots, as Anvil-Layouts' editor keeps them: every
 * edit is a small change to one plain object, so a copy is cheap and can't drift from
 * the real state the way a hand-written inverse can.
 */
export class History {
	private undoStack: string[] = [];
	private redoStack: string[] = [];
	/** The draft as of the last snapshot: what an undo returns to. */
	private baseline: string | null = null;
	private lastAt = 0;

	constructor(private now: () => number = () => Date.now()) {}

	get canUndo(): boolean {
		return this.undoStack.length > 0;
	}

	get canRedo(): boolean {
		return this.redoStack.length > 0;
	}

	reset(scene: Scene | null): void {
		this.undoStack = [];
		this.redoStack = [];
		this.baseline = scene ? JSON.stringify(scene) : null;
		this.lastAt = 0;
	}

	/**
	 * Call after each edit. Edits within COALESCE_MS of the last are one step; one
	 * marked `separate` (adding or deleting something) always starts its own.
	 */
	record(scene: Scene, separate = false): void {
		const now = this.now();
		if (this.baseline !== null && (separate || now - this.lastAt > COALESCE_MS)) {
			this.undoStack.push(this.baseline);
			if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
			this.redoStack = [];
			this.lastAt = now;
		}
		this.baseline = JSON.stringify(scene);
	}

	/** The scene to go back to, or null when there's nothing to undo. */
	undo(current: Scene): Scene | null {
		const previous = this.undoStack.pop();
		if (previous === undefined) return null;
		this.redoStack.push(JSON.stringify(current));
		return this.restore(previous);
	}

	redo(current: Scene): Scene | null {
		const next = this.redoStack.pop();
		if (next === undefined) return null;
		this.undoStack.push(JSON.stringify(current));
		return this.restore(next);
	}

	private restore(json: string): Scene {
		this.baseline = json;
		// The next edit starts its own step, rather than merging into what was undone.
		this.lastAt = 0;
		return JSON.parse(json) as Scene;
	}
}
