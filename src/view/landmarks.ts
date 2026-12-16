/**
 * Which landmarks a scene shows, and what their links point at. Plain code, no
 * Obsidian, so it's tested on its own. Drawing them is marks.ts.
 */

import { BlockLandmark, Point, Scene, Size } from "../scene/types";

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
