/**
 * Which landmarks a scene shows, and what their links point at. Plain code, no
 * Obsidian, so it's tested on its own. Drawing them is marks.ts.
 */

import { NoteLandmark } from "../scene/note-landmark";
import { BlockLandmark, Point, Scene, Size } from "../scene/types";

/** A landmark in a scene: one in the block, by index, or a note, by index into the scene's notes. */
export interface LandmarkRef {
	kind: "block" | "note";
	index: number;
}

/** "b3", "n0": a ref as text, for an element's data and for comparing. */
export function refKey(ref: LandmarkRef): string {
	return `${ref.kind === "block" ? "b" : "n"}${ref.index}`;
}

export function refFromKey(key: string | undefined): LandmarkRef | null {
	const match = /^([bn])(\d+)$/.exec(key ?? "");
	return match ? { kind: match[1] === "b" ? "block" : "note", index: Number(match[2]) } : null;
}

export function sameRef(a: LandmarkRef | null | undefined, b: LandmarkRef | null | undefined): boolean {
	return !!a && !!b && a.kind === b.kind && a.index === b.index;
}

/**
 * The notes on a scene, as a viewer is given them: null for one taken off the scene in
 * the editor but not saved yet, so the others keep their indexes.
 */
export type SceneNoteList = Array<NoteLandmark | null>;

/** The landmark a ref points at, or null. */
export function landmarkAt(scene: Scene, notes: SceneNoteList, ref: LandmarkRef): BlockLandmark | null {
	return (ref.kind === "block" ? scene.landmarks[ref.index] : notes[ref.index]) ?? null;
}

/** Every point landmark shown, block and note alike: not on a hidden layer. Areas and paths come later. */
export function shownLandmarks(scene: Scene, notes: SceneNoteList): Array<{ ref: LandmarkRef; landmark: BlockLandmark }> {
	const shown: Array<{ ref: LandmarkRef; landmark: BlockLandmark }> = [];
	for (const index of shownPoints(scene)) shown.push({ ref: { kind: "block", index }, landmark: scene.landmarks[index] });
	notes.forEach((landmark, index) => {
		if (landmark && landmark.shape.kind === "point" && !onHiddenLayer(scene, landmark)) shown.push({ ref: { kind: "note", index }, landmark });
	});
	return shown;
}

/** Whether a landmark's layer is hidden. One on a layer that isn't there counts as on the picture. */
export function onHiddenLayer(scene: Scene, landmark: BlockLandmark): boolean {
	return landmark.layer !== "" && scene.layers.some((l) => l.name === landmark.layer && l.hidden);
}

/** Whether a landmark's layer is locked, so it can't be dragged. */
export function onLockedLayer(scene: Scene, landmark: BlockLandmark): boolean {
	return landmark.layer !== "" && scene.layers.some((l) => l.name === landmark.layer && l.locked);
}

/**
 * The landmarks drawn as marks, by index into scene.landmarks: the points not on a
 * hidden layer. Areas and paths are drawn from a later version.
 */
export function shownPoints(scene: Scene): number[] {
	const shown: number[] = [];
	scene.landmarks.forEach((landmark, index) => {
		if (landmark.shape.kind === "point" && !onHiddenLayer(scene, landmark)) shown.push(index);
	});
	return shown;
}

export type LinkTarget = { kind: "note"; target: string; text: string } | { kind: "web"; url: string; text: string };

/**
 * What a landmark's link points at: a note, written "[[Name]]", "[[Name|shown as]]" or
 * just "Name", or a web address. Null for no link.
 */
export function linkTarget(link: string): LinkTarget | null {
	const text = link.trim();
	if (!text) return null;
	if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text) || /^mailto:/i.test(text)) return { kind: "web", url: text, text };
	const wiki = /^!?\[\[([^\]]*)\]\]$/.exec(text);
	const inner = wiki ? wiki[1] : text;
	const bar = inner.indexOf("|");
	const target = (bar >= 0 ? inner.slice(0, bar) : inner).trim();
	const shown = bar >= 0 ? inner.slice(bar + 1).trim() : "";
	if (!target) return null;
	return { kind: "note", target, text: shown || target.replace(/#.*$/, "") || target };
}

/** A point kept on the picture, in whole pixels. */
export function onPicture(point: Point, picture: Size | null): Point {
	const round = (n: number, max: number): number => Math.round(Math.min(Math.max(n, 0), max));
	if (!picture) return { x: Math.round(point.x), y: Math.round(point.y) };
	return { x: round(point.x, picture.width), y: round(point.y, picture.height) };
}
