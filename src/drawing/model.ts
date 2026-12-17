/**
 * Drawings: the shapes of a drawing layer, and the SVG file they're saved in. Plain
 * code, no Obsidian, so it's tested on its own. See DESIGN.md, "Drawing".
 *
 * Each shape Landmarks draws is a <path> carrying its shape as `data-lm-shape`, so it
 * can be edited again; the path's own outline is there for any other app. Whatever
 * else the file holds (drawn in another app, say) is kept as it is, under the shapes,
 * and left alone.
 *
 * Colors and line widths are the user's content, stored in the file, never taken from
 * the theme.
 */

import { Point, Size } from "../scene/types";

/** Shapes drawn by points: a path (open, or closed by clicking its first point) and a freehand line. */
export type PointsKind = "path" | "freehand";
/** Shapes drawn by dragging out a box, then turned about their middle. */
export type BoxKind = "rect" | "ellipse" | "triangle" | "hexagon";
/** Text, placed by a click: its top left corner is its one point. */
export type DrawKind = PointsKind | BoxKind | "text";

export const BOX_KINDS: readonly BoxKind[] = ["rect", "ellipse", "triangle", "hexagon"];
export const isBoxKind = (kind: string): kind is BoxKind => (BOX_KINDS as readonly string[]).includes(kind);

export interface DrawStyle {
	/** A CSS color for the line, or "" for none. */
	stroke: string;
	/** The line's width in picture pixels. */
	width: number;
	/** A CSS color to fill a closed shape with, or "" for none. */
	fill: string;
}

export interface DrawShape {
	kind: DrawKind;
	/** A path's or a freehand line's points; for a box shape, two opposite corners before it's turned. */
	points: Point[];
	/** A path that closes back to its first point. Box shapes are always closed. */
	closed: boolean;
	/** Degrees clockwise about the box's middle; text turns about its top left corner. Box shapes and text. */
	rotation: number;
	/**
	 * A text shape's color is its fill; its stroke is an outline around the letters,
	 * as wide as its width.
	 */
	style: DrawStyle;
	/** Text only: what it says (lines split by newlines), its size in drawing pixels, its font. */
	text?: TextSpec;
}

/**
 * A drawing is a picture file, shown as one: its text can use only the fonts a device
 * has, so it picks from the generic families, which every device and app has.
 */
export const TEXT_FONTS = ["sans-serif", "serif", "monospace", "cursive"] as const;
export type TextFont = (typeof TEXT_FONTS)[number];

export interface TextSpec {
	value: string;
	size: number;
	font: TextFont;
}

export const DEFAULT_TEXT: TextSpec = { value: "", size: 32, font: "sans-serif" };

/** Whether a shape turns: box shapes and text. */
export const turns = (shape: DrawShape): boolean => isBoxKind(shape.kind) || shape.kind === "text";

/** Text's lines, and the box they take, roughly: wide enough to hit and to outline when picked. */
export function textBox(shape: DrawShape): { lines: string[]; x: number; y: number; w: number; h: number } {
	const { value, size } = shape.text ?? DEFAULT_TEXT;
	const lines = value.split("\n");
	const at = shape.points[0] ?? { x: 0, y: 0 };
	const longest = Math.max(1, ...lines.map((l) => [...l].length));
	return { lines, x: at.x, y: at.y, w: longest * size * 0.6, h: lines.length * size * 1.2 };
}


export interface Drawing {
	/** The drawing's size: the picture's, so a point in it is a point on the picture. */
	size: Size;
	shapes: DrawShape[];
	/** What the file holds that Landmarks didn't draw, kept as written. */
	foreign: string;
}

export const DEFAULT_STYLE: DrawStyle = { stroke: "#d0312d", width: 4, fill: "" };

export const emptyDrawing = (size: Size): Drawing => ({ size: { ...size }, shapes: [], foreign: "" });

export const copyDrawing = (d: Drawing): Drawing => JSON.parse(JSON.stringify(d)) as Drawing;

export const sameDrawing = (a: Drawing | undefined, b: Drawing | undefined): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const round = (n: number): number => Math.round(n * 100) / 100;

/** A point turned `degrees` clockwise (y down) about another. */
function turn(p: Point, about: Point, degrees: number): Point {
	if (!degrees) return p;
	const a = (degrees * Math.PI) / 180;
	const [c, s] = [Math.cos(a), Math.sin(a)];
	const dx = p.x - about.x;
	const dy = p.y - about.y;
	return { x: about.x + dx * c - dy * s, y: about.y + dx * s + dy * c };
}

/** A box shape's box: its corners' left, top, width and height, and its middle. */
export function boxOf(shape: DrawShape): { x: number; y: number; w: number; h: number; middle: Point } {
	const [a, b] = [shape.points[0] ?? { x: 0, y: 0 }, shape.points[1] ?? shape.points[0] ?? { x: 0, y: 0 }];
	const x = Math.min(a.x, b.x);
	const y = Math.min(a.y, b.y);
	const w = Math.abs(a.x - b.x);
	const h = Math.abs(a.y - b.y);
	return { x, y, w, h, middle: { x: x + w / 2, y: y + h / 2 } };
}

/**
 * The shape as a line through points, turned and all: what's drawn, and what's hit.
 * An ellipse is a many-sided polygon close enough to tell.
 */
export function outline(shape: DrawShape): { points: Point[]; closed: boolean } {
	if (shape.kind === "text") {
		const { x, y, w, h } = textBox(shape);
		const corners = [
			{ x, y },
			{ x: x + w, y },
			{ x: x + w, y: y + h },
			{ x, y: y + h },
		];
		return { points: corners.map((p) => turn(p, { x, y }, shape.rotation)), closed: true };
	}
	if (!isBoxKind(shape.kind)) return { points: shape.points, closed: shape.closed };
	const { x, y, w, h, middle } = boxOf(shape);
	let points: Point[];
	if (shape.kind === "rect") {
		points = [
			{ x, y },
			{ x: x + w, y },
			{ x: x + w, y: y + h },
			{ x, y: y + h },
		];
	} else if (shape.kind === "triangle") {
		points = [
			{ x: x + w / 2, y },
			{ x: x + w, y: y + h },
			{ x, y: y + h },
		];
	} else if (shape.kind === "hexagon") {
		// Flat sides top and bottom: points at the left and right middles.
		points = [
			{ x: x + w / 4, y },
			{ x: x + (3 * w) / 4, y },
			{ x: x + w, y: y + h / 2 },
			{ x: x + (3 * w) / 4, y: y + h },
			{ x: x + w / 4, y: y + h },
			{ x, y: y + h / 2 },
		];
	} else {
		const steps = 48;
		points = Array.from({ length: steps }, (_, k) => {
			const a = (2 * Math.PI * k) / steps;
			return { x: middle.x + (w / 2) * Math.cos(a), y: middle.y + (h / 2) * Math.sin(a) };
		});
	}
	return { points: points.map((p) => turn(p, middle, shape.rotation)), closed: true };
}

/** SVG path data for a shape: an ellipse as an arc, so it's smooth in other apps too. */
export function shapePath(shape: DrawShape): string {
	if (shape.kind === "ellipse") {
		const { w, h, middle } = boxOf(shape);
		const [rx, ry] = [round(w / 2), round(h / 2)];
		const left = turn({ x: middle.x - w / 2, y: middle.y }, middle, shape.rotation);
		const right = turn({ x: middle.x + w / 2, y: middle.y }, middle, shape.rotation);
		const arc = (to: Point): string => `A${rx} ${ry} ${round(shape.rotation)} 1 0 ${round(to.x)} ${round(to.y)}`;
		return `M${round(left.x)} ${round(left.y)}${arc(right)}${arc(left)}Z`;
	}
	const { points, closed } = outline(shape);
	if (!points.length) return "";
	const d = points.map((p, i) => `${i ? "L" : "M"}${round(p.x)} ${round(p.y)}`).join("");
	// A single point still shows: a dot as wide as the line.
	return points.length === 1 ? `${d}h0` : closed ? `${d}Z` : d;
}

/** Escapes text for an attribute in double quotes. */
const attr = (text: string): string => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Escapes text between tags. */
const escapeText = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unattr = (text: string): string => text.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** What's kept of a shape in `data-lm-shape`: rounded, without anything left at its default. */
function shapeData(shape: DrawShape): string {
	const data: Record<string, unknown> = { kind: shape.kind, points: shape.points.map((p) => [round(p.x), round(p.y)]) };
	if (shape.closed && !isBoxKind(shape.kind)) data.closed = true;
	if (shape.rotation && turns(shape)) data.rotation = round(shape.rotation);
	if (shape.kind === "text" && shape.text) Object.assign(data, { text: shape.text.value, size: round(shape.text.size), font: shape.text.font });
	return JSON.stringify(data);
}

/** Text as a <text> element, a <tspan> a line, with its outline drawn under the letters. */
function textElement(shape: DrawShape): string {
	const { lines, x, y } = textBox(shape);
	const { size, font } = shape.text ?? DEFAULT_TEXT;
	const { stroke, width, fill } = shape.style;
	const [rx, ry] = [round(x), round(y)];
	const turned = shape.rotation ? ` transform="rotate(${round(shape.rotation)} ${rx} ${ry})"` : "";
	const outlined = stroke ? ` stroke="${attr(stroke)}" stroke-width="${round(width)}" stroke-linejoin="round" paint-order="stroke"` : "";
	const spans = lines.map((line, i) => `<tspan x="${rx}" dy="${round(i ? size * 1.2 : size * 0.9)}">${escapeText(line) || " "}</tspan>`).join("");
	return (
		`<text x="${rx}" y="${ry}" font-size="${round(size)}" font-family="${font}" fill="${attr(fill || "none")}"${outlined}${turned} ` +
		`xml:space="preserve" data-lm-shape="${attr(shapeData(shape))}">${spans}</text>`
	);
}

/** One shape as a <path> element. */
export function shapeElement(shape: DrawShape): string {
	if (shape.kind === "text") return textElement(shape);
	const { stroke, width, fill } = shape.style;
	const closed = isBoxKind(shape.kind) || shape.closed;
	return (
		`<path d="${shapePath(shape)}" fill="${attr(closed && fill ? fill : "none")}" stroke="${attr(stroke || "none")}" ` +
		`stroke-width="${round(width)}" stroke-linecap="round" stroke-linejoin="round" data-lm-shape="${attr(shapeData(shape))}"/>`
	);
}

/** The drawing as an SVG file. */
export function drawingSvg(drawing: Drawing): string {
	const { width, height } = drawing.size;
	const [w, h] = [round(width), round(height)];
	const lines = [`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`];
	const foreign = drawing.foreign.trimEnd();
	if (foreign.trim()) lines.push(foreign);
	for (const shape of drawing.shapes) lines.push(`  ${shapeElement(shape)}`);
	lines.push("</svg>", "");
	return lines.join("\n");
}

const ATTRIBUTE = (name: string): RegExp => new RegExp(String.raw`\s${name}\s*=\s*(?:"([^"]*)"|'([^']*)')`, "i");

function attribute(tag: string, name: string): string | null {
	const match = ATTRIBUTE(name).exec(tag);
	return match ? unattr(match[1] ?? match[2] ?? "") : null;
}

/** A shape from its `data-lm-shape` and its element's colors, or null when it can't be read. */
function readShape(tag: string): DrawShape | null {
	const data = attribute(tag, "data-lm-shape");
	if (!data) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(data);
	} catch {
		return null;
	}
	if (!parsed || typeof parsed !== "object") return null;
	const record = parsed as Record<string, unknown>;
	const kind = record.kind;
	if (kind !== "path" && kind !== "freehand" && kind !== "text" && !(BOX_KINDS as readonly unknown[]).includes(kind)) return null;
	const raw = Array.isArray(record.points) ? record.points : [];
	const points = raw
		.filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n)))
		.map(([x, y]) => ({ x, y }));
	const box = isBoxKind(kind as DrawKind);
	if (points.length < (box ? 2 : 1)) return null;
	const text = kind === "text" ? readText(record) : undefined;
	if (kind === "text" && !text) return null;
	const width = Number(attribute(tag, "stroke-width") ?? DEFAULT_STYLE.width);
	const color = (name: string): string => {
		const value = attribute(tag, name)?.trim() ?? "";
		return value === "none" ? "" : value;
	};
	const turned = box || kind === "text";
	return {
		kind: kind as DrawKind,
		points: kind === "text" ? points.slice(0, 1) : points,
		closed: box || record.closed === true,
		rotation: turned && typeof record.rotation === "number" && Number.isFinite(record.rotation) ? record.rotation : 0,
		style: { stroke: color("stroke"), width: Number.isFinite(width) && width > 0 ? width : DEFAULT_STYLE.width, fill: color("fill") },
		...(text ? { text } : {}),
	};
}

/** Text's words, size and font from its `data-lm-shape`, or null without words. */
function readText(record: Record<string, unknown>): TextSpec | null {
	const value = typeof record.text === "string" ? record.text : "";
	if (!value.trim()) return null;
	const size = typeof record.size === "number" && Number.isFinite(record.size) && record.size > 0 ? record.size : DEFAULT_TEXT.size;
	const font = (TEXT_FONTS as readonly unknown[]).includes(record.font) ? (record.font as TextFont) : DEFAULT_TEXT.font;
	return { value, size, font };
}

/**
 * A drawing read from an SVG file: the shapes Landmarks drew, and the rest kept as
 * written. `fallback` is the size when the file doesn't say.
 */
export function readDrawing(svg: string, fallback: Size): Drawing {
	const open = /<svg\b[^>]*>/i.exec(svg);
	const close = svg.lastIndexOf("</svg>");
	if (!open || close < open.index) return emptyDrawing(fallback);
	const number = (name: string): number | null => {
		const value = attribute(open[0], name);
		const n = value === null ? NaN : parseFloat(value);
		return Number.isFinite(n) && n > 0 ? n : null;
	};
	const box = attribute(open[0], "viewBox")?.trim().split(/[\s,]+/).map(Number) ?? [];
	const size = {
		width: box.length === 4 && box[2] > 0 ? box[2] : (number("width") ?? fallback.width),
		height: box.length === 4 && box[3] > 0 ? box[3] : (number("height") ?? fallback.height),
	};
	const body = svg.slice(open.index + open[0].length, close);
	const shapes: DrawShape[] = [];
	// Only what Landmarks wrote: paths, always one tag that closes itself, and text.
	const foreign = body.replace(/<path\b[^>]*\bdata-lm-shape\s*=[^>]*\/>|(<text\b[^>]*\bdata-lm-shape\s*=[^>]*>)[\s\S]*?<\/text>/gi, (tag, textTag?: string) => {
		const shape = readShape(textTag ?? tag);
		if (!shape) return tag;
		shapes.push(shape);
		return "";
	});
	// Lines the shapes stood on, left empty, go too.
	return { size, shapes, foreign: foreign.replace(/^\s*\n/gm, "").trimEnd() };
}

/** Distance from a point to the segment a–b. */
function segmentDistance(p: Point, a: Point, b: Point): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const length = dx * dx + dy * dy;
	const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
	return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Whether a point is inside a closed outline (even-odd). */
function inside(p: Point, points: Point[]): boolean {
	let within = false;
	for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
		const [a, b] = [points[i], points[j]];
		if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) within = !within;
	}
	return within;
}

/**
 * Whether a point is on a shape: within `tolerance` picture pixels of its line, or
 * inside it when it's filled.
 */
export function hitsShape(shape: DrawShape, p: Point, tolerance: number): boolean {
	const { points, closed } = outline(shape);
	if (!points.length) return false;
	if (shape.kind === "text") return inside(p, points) || points.some((a, i) => segmentDistance(p, a, points[(i + 1) % points.length]) <= tolerance);
	if (closed && shape.style.fill && points.length > 2 && inside(p, points)) return true;
	const reach = tolerance + shape.style.width / 2;
	if (points.length === 1) return Math.hypot(p.x - points[0].x, p.y - points[0].y) <= reach;
	const last = closed ? points.length : points.length - 1;
	for (let i = 0; i < last; i++) if (segmentDistance(p, points[i], points[(i + 1) % points.length]) <= reach) return true;
	return false;
}

/** The topmost shape at a point, by index, or -1. */
export function shapeAt(drawing: Drawing, p: Point, tolerance: number): number {
	for (let i = drawing.shapes.length - 1; i >= 0; i--) if (hitsShape(drawing.shapes[i], p, tolerance)) return i;
	return -1;
}

/** A shape moved by (dx, dy). */
export function movedShape(shape: DrawShape, dx: number, dy: number): DrawShape {
	return { ...shape, points: shape.points.map((p) => ({ x: round(p.x + dx), y: round(p.y + dy) })) };
}

/**
 * A freehand line's points, thinned: each kept point at least `step` from the last,
 * and the very last kept, so the line ends where the pointer did.
 */
export function thinned(points: Point[], step: number): Point[] {
	if (points.length < 3) return points.map((p) => ({ x: round(p.x), y: round(p.y) }));
	const kept: Point[] = [points[0]];
	for (const p of points.slice(1, -1)) {
		const last = kept[kept.length - 1];
		if (Math.hypot(p.x - last.x, p.y - last.y) >= step) kept.push(p);
	}
	kept.push(points[points.length - 1]);
	return kept.map((p) => ({ x: round(p.x), y: round(p.y) }));
}

/**
 * A box dragged from `from` to `to`; held square (a circle, a regular triangle's box,
 * an even hexagon) when `even`, its longer side kept.
 */
export function draggedBox(from: Point, to: Point, even: boolean, kind: BoxKind): Point[] {
	if (!even) return [from, to];
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const side = Math.max(Math.abs(dx), Math.abs(dy));
	// Even shapes: a triangle with equal sides is √3/2 as tall as it's wide; a hexagon √3/2 as tall too.
	const ratio = kind === "triangle" || kind === "hexagon" ? Math.sqrt(3) / 2 : 1;
	const w = Math.abs(dx) >= Math.abs(dy) ? side : side / ratio;
	const h = w * ratio;
	return [from, { x: from.x + Math.sign(dx || 1) * w, y: from.y + Math.sign(dy || 1) * h }];
}

/**
 * A color as a drawing keeps it: a palette color's reference, `var(--name, #hex)`, as
 * its value, since the file is drawn outside Obsidian too and never follows the theme.
 */
export function plainColor(value: string): string {
	return value.replace(/var\(\s*--[\w-]+\s*,\s*([^()]*(?:\([^()]*\))?[^()]*)\)/g, (_, fallback: string) => fallback.trim()).trim();
}

/** How many recent colors are kept. */
export const RECENT_COLORS = 8;

/**
 * The recent colors with one just used put first: once each (case aside), the oldest
 * dropping off past `max`. No color ("") isn't kept.
 */
export function withRecentColor(recent: readonly string[], color: string, max = RECENT_COLORS): string[] {
	const used = color.trim();
	if (!used) return recent.slice(0, max);
	const key = used.toLowerCase();
	return [used, ...recent.filter((c) => c.toLowerCase() !== key)].slice(0, max);
}
