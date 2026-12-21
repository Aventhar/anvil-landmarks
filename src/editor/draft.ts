/**
 * The scene editor's working copy and the edits that need more than one change to
 * stay consistent: renaming a layer renames it everywhere it's named, deleting one
 * leaves nothing pointing at it. Plus the undo history and how things are named in
 * the tree. Plain code, no Obsidian, so it's tested on its own.
 */

import { settled } from "../scene/view-settings";
import { NoteLandmark } from "../scene/note-landmark";
import { BlockLandmark, LandmarkShape, Layer, Point, Scene } from "../scene/types";
import { copyShape, sameShape } from "../view/shapes";
import { writeScene } from "../scene/write";

/** What the Selected pane shows. A note is by index into the editor's note drafts. */
export type Selection =
	| { kind: "scene" }
	| { kind: "layer"; index: number }
	| { kind: "landmark"; index: number }
	| { kind: "note"; index: number }
	| { kind: "overlay"; index: number }
	| { kind: "view"; name: string }
	| { kind: "tour"; index: number };

/**
 * A note landmark as the editor holds it until Save: its properties as they'll be
 * written. Taken off the scene, it stays in the list, marked, so the others keep their
 * places in it (and undo can bring it back).
 */
export interface NoteDraft {
	landmark: NoteLandmark;
	/** Taken off the scene: saving removes its landmark- properties. The note itself stays. */
	removed: boolean;
	/** Made from a block landmark: the note is created when the scene is saved. */
	created: boolean;
	/** A created note's text, below its properties: the block landmark's link. */
	body: string;
}

/** A note draft for a note as it is in the vault. */
export function noteDraft(landmark: NoteLandmark): NoteDraft {
	return { landmark: JSON.parse(JSON.stringify(landmark)) as NoteLandmark, removed: false, created: false, body: "" };
}

/** Whether two lists of note drafts would save the same. */
export function sameNotes(a: NoteDraft[], b: NoteDraft[]): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

export function copyNotes(notes: NoteDraft[]): NoteDraft[] {
	return JSON.parse(JSON.stringify(notes)) as NoteDraft[];
}

/**
 * Turns a block landmark into a note landmark, to be created as a note when saved: its
 * place, label, other names, icon and layer go across, and its link goes into the
 * note. `path` is where the note will be. Returns the new note's index.
 */
export function makeNote(scene: Scene, notes: NoteDraft[], index: number, path: string): number {
	const block = scene.landmarks[index];
	if (!block) return -1;
	scene.landmarks.splice(index, 1);
	const basename = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
	notes.push({
		landmark: { ...JSON.parse(JSON.stringify(block)) as BlockLandmark, label: block.label || basename, link: path, id: "", note: path },
		removed: false,
		created: true,
		body: block.link ? `${block.link}\n` : "",
	});
	return notes.length - 1;
}

/** A deep copy, so the draft never shares anything with what was read or saved. */
export function copyScene(scene: Scene): Scene {
	return JSON.parse(JSON.stringify(scene)) as Scene;
}

/** Whether two scenes would be written the same: what Save would change. */
export function sameScene(a: Scene, b: Scene): boolean {
	return writeScene(settled(a)) === writeScene(settled(b));
}

/** A selection that still points at something, falling back to the scene. */
export function validSelection(scene: Scene, selection: Selection, notes: NoteDraft[] = []): Selection {
	if (selection.kind === "layer" && !scene.layers[selection.index]) return { kind: "scene" };
	if (selection.kind === "landmark" && !scene.landmarks[selection.index]) return { kind: "scene" };
	if (selection.kind === "note" && (!notes[selection.index] || notes[selection.index].removed)) return { kind: "scene" };
	if (selection.kind === "overlay" && !scene.overlays[selection.index]) return { kind: "scene" };
	if (selection.kind === "view" && !(selection.name in scene.views)) return { kind: "scene" };
	if (selection.kind === "tour" && !scene.tours[selection.index]) return { kind: "scene" };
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
	const { content } = layer;
	if (content.kind === "grid") return content.grid.kind === "hex" ? "hexagon" : content.grid.kind === "dots" ? "grip" : "grid";
	return content.kind === "image" ? (content.onTop ? "frame" : "image") : content.kind === "drawing" ? "pen-tool" : content.kind === "fog" ? "cloud-fog" : "folder";
}

/**
 * The landmarks as the tree lists them: those on the picture itself first, then each
 * layer's, in stacking order. `indexes` are into scene.landmarks, `notes` into the
 * note drafts; notes taken off the scene aren't listed.
 */
export function landmarkGroups(scene: Scene, notes: NoteDraft[] = []): Array<{ layer: string; indexes: number[]; notes: number[] }> {
	const groups = [{ layer: "", indexes: [] as number[], notes: [] as number[] }, ...scene.layers.map((l) => ({ layer: l.name, indexes: [] as number[], notes: [] as number[] }))];
	const groupOf = (layer: string) => groups.find((g) => g.layer === layer) ?? groups[0];
	scene.landmarks.forEach((landmark, index) => groupOf(landmark.layer).indexes.push(index));
	notes.forEach((note, index) => {
		if (!note.removed) groupOf(note.landmark.layer).notes.push(index);
	});
	return groups.filter((g) => g.indexes.length > 0 || g.notes.length > 0);
}

/** Whether a layer, by name, is locked; "" (on the picture) never is. */
export function layerLocked(scene: Scene, name: string): boolean {
	return name !== "" && scene.layers.some((l) => l.name === name && l.locked);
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
	for (const own of Object.values(scene.viewSettings ?? {})) {
		if (!(old in own.layers)) continue;
		own.layers[next] = own.layers[old];
		delete own.layers[old];
	}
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
	for (const own of Object.values(scene.viewSettings ?? {})) delete own.layers[layer.name];
}

/** Renames an overlay, and in the views that choose it. The name is checked by the caller. */
export function renameOverlay(scene: Scene, index: number, name: string): void {
	const overlay = scene.overlays[index];
	if (!overlay) return;
	const old = overlay.name;
	overlay.name = name;
	for (const view of Object.keys(scene.viewOverlays)) scene.viewOverlays[view] = scene.viewOverlays[view].map((n) => (n === old ? name : n));
	for (const own of Object.values(scene.viewSettings ?? {})) {
		if (!(old in own.overlays)) continue;
		own.overlays[name] = own.overlays[old];
		delete own.overlays[old];
	}
}

/** Deletes an overlay, and the views that chose it stop naming it. */
export function deleteOverlay(scene: Scene, index: number): void {
	const overlay = scene.overlays[index];
	if (!overlay) return;
	scene.overlays.splice(index, 1);
	for (const view of Object.keys(scene.viewOverlays)) scene.viewOverlays[view] = scene.viewOverlays[view].filter((n) => n !== overlay.name);
	for (const own of Object.values(scene.viewSettings ?? {})) delete own.overlays[overlay.name];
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
	return addShape(scene, { kind: "point", at }, layer);
}

/** Adds a landmark of any shape, with nothing but its place, and returns its index. */
export function addShape(scene: Scene, shape: LandmarkShape, layer = ""): number {
	scene.landmarks.push({
		shape: copyShape(shape),
		label: "",
		aliases: [],
		link: "",
		icon: null,
		layer: scene.layers.some((l) => l.name === layer) ? layer : "",
		id: "",
		zoom: null,
		color: "",
		size: null,
		status: null,
		number: "",
		terrain: "",
		width: null,
	});
	return scene.landmarks.length - 1;
}

/** Moves a point landmark, block or note. False, changing nothing, for one that isn't a point or is already there. */
export function movePoint(scene: Scene, index: number, at: Point): boolean {
	return moveLandmarkTo(scene.landmarks[index], at);
}

export function moveLandmarkTo(landmark: BlockLandmark | undefined, at: Point): boolean {
	const shape = landmark?.shape;
	if (shape?.kind !== "point" || (shape.at.x === at.x && shape.at.y === at.y)) return false;
	shape.at = { x: at.x, y: at.y };
	return true;
}

/** Gives a landmark, block or note, a new shape. False, changing nothing, when it's the same. */
export function reshape(landmark: BlockLandmark | undefined, shape: LandmarkShape): boolean {
	if (!landmark || sameShape(landmark.shape, shape)) return false;
	landmark.shape = copyShape(shape);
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
export class History<T = Scene> {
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

	reset(scene: T | null): void {
		this.undoStack = [];
		this.redoStack = [];
		this.baseline = scene ? JSON.stringify(scene) : null;
		this.lastAt = 0;
	}

	/**
	 * Call after each edit. Edits within COALESCE_MS of the last are one step; one
	 * marked `separate` (adding or deleting something) always starts its own.
	 */
	record(scene: T, separate = false): void {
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
	undo(current: T): T | null {
		const previous = this.undoStack.pop();
		if (previous === undefined) return null;
		this.redoStack.push(JSON.stringify(current));
		return this.restore(previous);
	}

	redo(current: T): T | null {
		const next = this.redoStack.pop();
		if (next === undefined) return null;
		this.undoStack.push(JSON.stringify(current));
		return this.restore(next);
	}

	private restore(json: string): T {
		this.baseline = json;
		// The next edit starts its own step, rather than merging into what was undone.
		this.lastAt = 0;
		return JSON.parse(json) as T;
	}
}
