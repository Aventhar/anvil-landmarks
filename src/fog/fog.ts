/**
 * Fog: a layer that covers the scene until parts of it are cleared, for exploring a
 * map in a game, or showing a diagram a piece at a time. A fog layer is a layer like
 * any other, so views choose who sees it (a Players view shows it, a GM view
 * doesn't). Parts are cleared two ways: a whole area landmark at once, by name in the
 * block (`cleared: [Hall, Cellar]`), or by brushing, in strokes saved in an SVG file
 * of their own in the Anvil folder's Drawings (`fog: Drawings/Keep fog.svg`). Areas
 * clear first, then strokes in order: a cover stroke puts fog back over a cleared
 * room. Landmarks under fog are hidden with it.
 *
 * Plain code, no Obsidian, so it's tested on its own.
 */

import { plural } from "../kit/text";
import { FogContent, Layer, Point, Scene, Size } from "../scene/types";
import { LandmarkRef, SceneNoteList, landmarkAt, sameRef } from "../view/landmarks";
import { stopName } from "../tour/tour";
import { insidePolygon } from "../view/shapes";
import { findFocus } from "../window-plan";

/** Fog's color when the layer doesn't give one: near black, the same in any theme. */
export const FOG_COLOR = "#1b1b1f";

export type FogMode = "clear" | "cover";

/** One brush stroke: where it went, how wide (picture pixels), and what it did. */
export interface FogStroke {
	mode: FogMode;
	width: number;
	points: Point[];
}


/** The fog layers of a scene, in order. */
export function fogLayers(scene: Scene): Array<Layer & { content: FogContent }> {
	return scene.layers.filter((l): l is Layer & { content: FogContent } => l.content.kind === "fog");
}

/** The outlines of the cleared areas that can be found: names of points, or of nothing, are passed by. */
export function clearedAreas(scene: Scene, notes: SceneNoteList, cleared: readonly string[]): Point[][] {
	const areas: Point[][] = [];
	for (const name of cleared) {
		const ref = findFocus(scene, notes, name);
		const landmark = ref ? landmarkAt(scene, notes, ref) : null;
		if (landmark?.shape.kind === "area") areas.push(landmark.shape.points);
	}
	return areas;
}

/** The names in `cleared` that don't name an area on the scene, to say so. */
export function missingCleared(scene: Scene, notes: SceneNoteList, cleared: readonly string[]): string[] {
	return cleared.filter((name) => {
		const ref = findFocus(scene, notes, name);
		return ref === null || landmarkAt(scene, notes, ref)?.shape.kind !== "area";
	});
}

/**
 * The cleared list with an area added, or taken off if it's there under any of its
 * names. An area is listed by its id, or its label; a note's area by its note's name.
 */
export function toggleArea(scene: Scene, notes: SceneNoteList, cleared: readonly string[], ref: LandmarkRef): string[] {
	const listed = cleared.filter((name) => sameRef(findFocus(scene, notes, name), ref));
	if (listed.length) return cleared.filter((name) => !listed.includes(name));
	const landmark = landmarkAt(scene, notes, ref);
	const note = ref.kind === "note" ? (notes[ref.index]?.note ?? "") : "";
	const name = landmark ? stopName(landmark, note) : "";
	return name ? [...cleared, name] : [...cleared];
}

/** The smallest area landmark a point is in, of those given, or null. */
export function areaAt(p: Point, shown: ReadonlyArray<{ ref: LandmarkRef; points: Point[] }>): LandmarkRef | null {
	let best: { ref: LandmarkRef; size: number } | null = null;
	for (const { ref, points } of shown) {
		if (!insidePolygon(p, points)) continue;
		const xs = points.map((q) => q.x);
		const ys = points.map((q) => q.y);
		const size = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
		if (!best || size < best.size) best = { ref, size };
	}
	return best?.ref ?? null;
}

/** Whether a name is in a cleared list, case aside. */
export const isCleared = (cleared: readonly string[], name: string): boolean => cleared.some((c) => c.toLowerCase() === name.toLowerCase());

/** The cleared list with an area added, or taken off when it's there. */
export function toggledCleared(cleared: readonly string[], name: string): string[] {
	return isCleared(cleared, name) ? cleared.filter((c) => c.toLowerCase() !== name.toLowerCase()) : [...cleared, name];
}

/** How far a point is from a line segment. */
function segmentDistance(p: Point, a: Point, b: Point): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const length = dx * dx + dy * dy;
	const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length));
	return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Whether a stroke, with its round ends, covers a point. */
export function strokeCovers(stroke: FogStroke, p: Point): boolean {
	const { points } = stroke;
	const reach = stroke.width / 2;
	if (points.length === 1) return Math.hypot(p.x - points[0].x, p.y - points[0].y) <= reach;
	for (let i = 1; i < points.length; i++) if (segmentDistance(p, points[i - 1], points[i]) <= reach) return true;
	return false;
}

/** Whether a point is still under a fog layer: not in a cleared area, or covered again since. */
export function underFog(p: Point, areas: readonly Point[][], strokes: readonly FogStroke[]): boolean {
	let fogged = !areas.some((area) => insidePolygon(p, area));
	for (const stroke of strokes) if (strokeCovers(stroke, p)) fogged = stroke.mode === "cover";
	return fogged;
}

const num = (n: number): string => String(Math.round(n * 10) / 10);

/** A stroke as SVG path data: "M x y L x y…", a dab as a line of no length, which round ends draw as a dot. */
export function strokePath(points: readonly Point[]): string {
	if (!points.length) return "";
	const [first, ...rest] = points;
	const more = rest.length ? rest : [first];
	return `M${num(first.x)} ${num(first.y)}${more.map((p) => ` L${num(p.x)} ${num(p.y)}`).join("")}`;
}

function readPath(d: string): Point[] {
	const values = (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/gi) ?? []).map(Number);
	const points: Point[] = [];
	for (let i = 0; i + 1 < values.length; i += 2) points.push({ x: values[i], y: values[i + 1] });
	// A dab is written as one point drawn to itself.
	if (points.length === 2 && points[0].x === points[1].x && points[0].y === points[1].y) points.pop();
	return points;
}

/**
 * The strokes file: an SVG the picture's size, with each stroke a path, cleared ground
 * white over black fog, so it reads as a map of what's been cleared in any app.
 */
export function fogFileSvg(strokes: readonly FogStroke[], size: Size): string {
	const w = num(size.width);
	const h = num(size.height);
	const paths = strokes.map(
		(s) =>
			`  <path data-lm-fog="${s.mode}" d="${strokePath(s.points)}" fill="none" stroke="${s.mode === "clear" ? "#fff" : "#000"}" stroke-width="${num(s.width)}" stroke-linecap="round" stroke-linejoin="round"/>`
	);
	return [`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`, `  <rect width="${w}" height="${h}" fill="#000"/>`, ...paths, "</svg>", ""].join("\n");
}

/** The strokes in a fog file, in order. Anything else in it is passed by. */
export function readFogFile(svg: string): FogStroke[] {
	const strokes: FogStroke[] = [];
	for (const tag of svg.match(/<path\b[^>]*>/g) ?? []) {
		const mode = /\bdata-lm-fog="(clear|cover)"/.exec(tag)?.[1] as FogMode | undefined;
		const d = /\bd="([^"]*)"/.exec(tag)?.[1];
		const width = Number(/\bstroke-width="([^"]*)"/.exec(tag)?.[1]);
		if (!mode || !d || !Number.isFinite(width) || width <= 0) continue;
		const points = readPath(d);
		if (points.length) strokes.push({ mode, width, points });
	}
	return strokes;
}

/** A brushed line's points, dropping those closer than `step` to the last kept, so files stay small. */
export function thinStroke(points: readonly Point[], step: number): Point[] {
	const kept: Point[] = [];
	for (const p of points) {
		const last = kept[kept.length - 1];
		if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= step) kept.push(p);
	}
	const end = points[points.length - 1];
	if (end && kept.length > 1 && kept[kept.length - 1] !== end) kept.push(end);
	return kept;
}

/** "Keep fog.svg": a fog file's name, from its note's. */
export const fogFileName = (noteName: string): string => `${noteName.replace(/\.md$/i, "")} fog.svg`;

/** "Fog: 2 areas cleared, and brushed": what a fog layer holds, in a word or two. */
export function fogText(content: FogContent): string {
	const areas = content.cleared.length;
	const cleared = areas ? `${plural(areas, "area")} cleared` : "";
	if (cleared && content.file) return `Fog: ${cleared}, and brushed`;
	if (cleared) return `Fog: ${cleared}`;
	return content.file ? "Fog, brushed" : "Fog, all covered";
}
