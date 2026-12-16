/**
 * Areas and paths: where their label goes, what's inside, and changing their points.
 * Plain code, no Obsidian, so it's tested on its own. Drawing them is in the viewer.
 */

import { LandmarkShape, Point, Size } from "../scene/types";

/** The fewest points an area and a path can have. */
export const MIN_POINTS = { area: 3, path: 2 } as const;

/** Points as an SVG points attribute: "x,y x,y". */
export function pointsAttr(points: Point[]): string {
	return points.map((p) => `${p.x},${p.y}`).join(" ");
}

/** The points a shape is drawn through: a point's one, or an area's or path's. */
export function shapePoints(shape: LandmarkShape): Point[] {
	return shape.kind === "point" ? [shape.at] : shape.points;
}

/** The box around some points. */
export function bounds(points: Point[]): { x: number; y: number; width: number; height: number } {
	const xs = points.map((p) => p.x);
	const ys = points.map((p) => p.y);
	const x = Math.min(...xs);
	const y = Math.min(...ys);
	return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** An area's size, in square picture pixels, whichever way round its points go. */
export function polygonArea(points: Point[]): number {
	let sum = 0;
	for (let i = 0; i < points.length; i++) {
		const a = points[i];
		const b = points[(i + 1) % points.length];
		sum += a.x * b.y - b.x * a.y;
	}
	return Math.abs(sum) / 2;
}

/** A path's length, in picture pixels. */
export function pathLength(points: Point[]): number {
	let length = 0;
	for (let i = 1; i < points.length; i++) length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
	return length;
}

/** Whether a point is inside an area's outline (on the edge counts either way). */
export function insidePolygon(point: Point, points: Point[]): boolean {
	let inside = false;
	for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
		const a = points[i];
		const b = points[j];
		if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
	}
	return inside;
}

/** An area's centre of mass, or the average of its points when it has no size. */
function centroid(points: Point[]): Point {
	let area = 0;
	let x = 0;
	let y = 0;
	for (let i = 0; i < points.length; i++) {
		const a = points[i];
		const b = points[(i + 1) % points.length];
		const cross = a.x * b.y - b.x * a.y;
		area += cross;
		x += (a.x + b.x) * cross;
		y += (a.y + b.y) * cross;
	}
	if (Math.abs(area) < 1e-9) return { x: points.reduce((s, p) => s + p.x, 0) / points.length, y: points.reduce((s, p) => s + p.y, 0) / points.length };
	return { x: x / (3 * area), y: y / (3 * area) };
}

/**
 * The middle of the widest stretch inside an area along a level line: for an outline
 * bent round so its centre of mass falls outside it, like an L or a C.
 */
function widestInside(points: Point[], y: number): Point | null {
	const crossings: number[] = [];
	for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
		const a = points[i];
		const b = points[j];
		if (a.y > y !== b.y > y) crossings.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
	}
	crossings.sort((m, n) => m - n);
	let best: Point | null = null;
	let widest = -1;
	for (let i = 0; i + 1 < crossings.length; i += 2) {
		const width = crossings[i + 1] - crossings[i];
		if (width > widest) {
			widest = width;
			best = { x: (crossings[i] + crossings[i + 1]) / 2, y };
		}
	}
	return best;
}

/** The point halfway along a path. */
export function midway(points: Point[]): Point {
	const half = pathLength(points) / 2;
	let gone = 0;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1];
		const b = points[i];
		const leg = Math.hypot(b.x - a.x, b.y - a.y);
		if (gone + leg >= half && leg > 0) {
			const t = (half - gone) / leg;
			return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
		}
		gone += leg;
	}
	return points[0];
}

/**
 * Where a landmark's pin and label go: a point's own place, the middle of an area
 * (inside it, even when the outline is bent round), or halfway along a path.
 */
export function anchorOf(shape: LandmarkShape): Point {
	if (shape.kind === "point") return shape.at;
	if (shape.kind === "path") return midway(shape.points);
	const centre = centroid(shape.points);
	if (insidePolygon(centre, shape.points)) return centre;
	const box = bounds(shape.points);
	// Try level lines through the centre, then spread out, until one is inside.
	for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
		const across = widestInside(shape.points, t === 0.5 ? centre.y : box.y + box.height * t);
		if (across) return across;
	}
	return centre;
}

/** A shape moved by an offset, kept on the picture as a whole: it stops at the edge rather than changing. */
export function translated(shape: LandmarkShape, dx: number, dy: number, picture: Size | null): LandmarkShape {
	const box = bounds(shapePoints(shape));
	if (picture) {
		dx = Math.min(Math.max(dx, -box.x), picture.width - box.x - box.width);
		dy = Math.min(Math.max(dy, -box.y), picture.height - box.y - box.height);
	}
	dx = Math.round(dx);
	dy = Math.round(dy);
	const move = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy });
	if (shape.kind === "point") return { kind: "point", at: move(shape.at) };
	return { kind: shape.kind, points: shape.points.map(move) };
}

/** An area or path with one point moved. */
export function withPoint(shape: LandmarkShape, index: number, at: Point): LandmarkShape {
	if (shape.kind === "point") return { kind: "point", at: { ...at } };
	return { kind: shape.kind, points: shape.points.map((p, i) => (i === index ? { ...at } : { ...p })) };
}

/** An area or path with a point put in after `after`, between it and the next. */
export function withPointAdded(shape: LandmarkShape, after: number, at: Point): LandmarkShape {
	if (shape.kind === "point") return shape;
	const points = shape.points.map((p) => ({ ...p }));
	points.splice(after + 1, 0, { ...at });
	return { kind: shape.kind, points };
}

/** An area or path with a point taken out, or null when it has the fewest it can have. */
export function withPointRemoved(shape: LandmarkShape, index: number): LandmarkShape | null {
	if (shape.kind === "point" || shape.points.length <= MIN_POINTS[shape.kind]) return null;
	return { kind: shape.kind, points: shape.points.filter((_, i) => i !== index).map((p) => ({ ...p })) };
}

/** The middles of the sides, where a point can be added: for an area, the side back to the start too. */
export function midpoints(shape: LandmarkShape): Array<{ after: number; at: Point }> {
	if (shape.kind === "point") return [];
	const { points } = shape;
	const sides = shape.kind === "area" ? points.length : points.length - 1;
	const mids: Array<{ after: number; at: Point }> = [];
	for (let i = 0; i < sides; i++) {
		const a = points[i];
		const b = points[(i + 1) % points.length];
		mids.push({ after: i, at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } });
	}
	return mids;
}

/** Whether two shapes are the same. */
export function sameShape(a: LandmarkShape, b: LandmarkShape): boolean {
	const pa = shapePoints(a);
	const pb = shapePoints(b);
	return a.kind === b.kind && pa.length === pb.length && pa.every((p, i) => p.x === pb[i].x && p.y === pb[i].y);
}

/** A copy of a shape. */
export function copyShape(shape: LandmarkShape): LandmarkShape {
	if (shape.kind === "point") return { kind: "point", at: { ...shape.at } };
	return { kind: shape.kind, points: shape.points.map((p) => ({ ...p })) };
}
