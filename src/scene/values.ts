/**
 * Reading the small values a scene block writes: points, sizes, scales, grids and
 * icons. Each takes what YAML gave and returns the value, or a message saying what's
 * wrong in the user's terms. Plain code, no Obsidian.
 */

import { PICTURE_EXTENSIONS, isPicture } from "../kit/pictures";
import type { PinShape, PinSize } from "../look";
import { Calibration, Grid, LandmarkIcon, Point, ReviewStatus, Scale, Size, ViewerAlign, VIEWER_ALIGNS, ViewSize, ZoomRange } from "./types";

export type Read<T> = { value: T } | { problem: string };

const NUMBER = String.raw`-?\d+(?:\.\d+)?`;

const ok = <T>(value: T): Read<T> => ({ value });
const bad = <T>(problem: string): Read<T> => ({ problem });

function finite(value: unknown): number | null {
	const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
	return Number.isFinite(n) ? n : null;
}

/** A positive number, or null. */
export function positive(value: unknown): number | null {
	const n = finite(value);
	return n !== null && n > 0 ? n : null;
}

/** "1240, 860", "1240 860" or [1240, 860]. */
export function readPoint(value: unknown): Read<Point> {
	const parts = Array.isArray(value)
		? value
		: typeof value === "string"
			? value.trim().split(/\s*,\s*|\s+/)
			: null;
	if (parts?.length === 2) {
		const x = finite(parts[0]);
		const y = finite(parts[1]);
		if (x !== null && y !== null) return ok({ x, y });
	}
	return bad("should be two numbers, x then y, such as 1240, 860.");
}

/**
 * Several points: "300,200 900,200 900,640", or a list of points. At least `min`.
 */
export function readPoints(value: unknown, min: number): Read<Point[]> {
	// Written as text, numbers pair up in order, whatever separates them: "300,200
	// 900,200" and "300, 200, 900, 200" are the same two points.
	if (typeof value === "string") {
		const numbers = value.split(/[\s,]+/).filter(Boolean).map(finite);
		if (numbers.length >= 2 && numbers.length % 2 === 0 && numbers.every((n): n is number => n !== null)) {
			const points: Point[] = [];
			for (let i = 0; i < numbers.length; i += 2) points.push({ x: numbers[i], y: numbers[i + 1] });
			return points.length >= min ? ok(points) : bad(`needs at least ${min} points.`);
		}
		return bad("should be pairs of numbers, x then y, such as 300,200 900,200 900,640.");
	}
	if (!Array.isArray(value)) return bad("should be a list of points, such as 300,200 900,200 900,640.");
	const points: Point[] = [];
	for (const item of value) {
		const point = readPoint(item);
		if ("problem" in point) return bad(`has a point that ${point.problem}`);
		points.push(point.value);
	}
	return points.length >= min ? ok(points) : bad(`needs at least ${min} points.`);
}

/** "4096 x 3072", "4096×3072" or [4096, 3072]. */
export function readSize(value: unknown): Read<Size> {
	const parts = Array.isArray(value) ? value : typeof value === "string" ? value.trim().split(/\s*[x×,]\s*|\s+/i) : null;
	if (parts?.length === 2) {
		const width = positive(parts[0]);
		const height = positive(parts[1]);
		if (width !== null && height !== null) return ok({ width, height });
	}
	return bad("should be a width and a height in pixels, such as 4096 x 3072.");
}

const VIEW_SIZE = /^(\d+(?:\.\d+)?)\s*(px|%)?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:px)?$/i;

/** "800 x 500", or "100% x 500": how big a scene shows in a note. */
export function readViewSize(value: unknown): Read<ViewSize> {
	const match = typeof value === "string" ? VIEW_SIZE.exec(value.trim()) : null;
	const problem = "should be a width and a height, such as 800 x 500 (in pixels, keeping that shape) or 100% x 500 (the note's width).";
	if (!match) return bad(problem);
	const width = Number(match[1]);
	const height = Number(match[3]);
	const widthUnit = match[2] === "%" ? "%" : "px";
	if (!(width > 0) || !(height > 0) || (widthUnit === "%" && width > 100)) return bad(problem);
	return ok({ width, widthUnit, height });
}

/** A view size as the block writes it. */
export function viewSizeText(d: ViewSize): string {
	return `${Math.round(d.width * 100) / 100}${d.widthUnit === "%" ? "%" : ""} x ${Math.round(d.height)}`;
}

/** left, center or right; "centre" too. */
export function readAlign(value: unknown): Read<ViewerAlign> {
	const word = typeof value === "string" ? value.trim().toLowerCase() : "";
	const align = word === "centre" ? "center" : word;
	return VIEWER_ALIGNS.includes(align as ViewerAlign) ? ok(align as ViewerAlign) : bad("should be left, center or right.");
}

const SCALE = new RegExp(String.raw`^(${NUMBER})\s*px\s*=\s*(${NUMBER})\s*(\S.*)$`, "i");

/** "70 px = 5 ft". */
export function readScale(value: unknown): Read<Scale> {
	const match = typeof value === "string" ? SCALE.exec(value.trim()) : null;
	const pixels = positive(match?.[1]);
	const amount = positive(match?.[2]);
	const unit = match?.[3]?.trim() ?? "";
	if (match && pixels !== null && amount !== null && unit) return ok({ pixels, amount, unit });
	return bad("should say how many pixels make how much of a unit, such as 70 px = 5 ft.");
}

/** "120,40 820,40 = 200 m": a line along something of known length. */
export function readCalibration(value: unknown): Read<Calibration> {
	const text = typeof value === "string" ? value.trim() : "";
	const equals = text.lastIndexOf("=");
	if (equals > 0) {
		const line = readPoints(text.slice(0, equals), 2);
		const length = new RegExp(String.raw`^(${NUMBER})\s*(\S.*)$`).exec(text.slice(equals + 1).trim());
		const amount = positive(length?.[1]);
		const unit = length?.[2]?.trim() ?? "";
		if ("value" in line && line.value.length === 2 && amount !== null && unit) {
			const [from, to] = line.value as [Point, Point];
			if (from.x !== to.x || from.y !== to.y) return ok({ from, to, amount, unit });
			return bad("is a line of no length: its two ends are the same point.");
		}
	}
	return bad("should be a line's two ends and its real length, such as 120,40 820,40 = 200 m.");
}

/**
 * "square 70", "square 5 ft", "hex 1 mi pointy", optionally "offset 10,5": the kind,
 * the size in pixels or in a unit, which way hexes point (flat unless it says), and
 * where the grid starts.
 */
export function readGrid(value: unknown): Read<Grid> {
	let rest = typeof value === "string" ? value.trim() : "";
	const head = new RegExp(String.raw`^(square|hex|dots?|triangles?)\s+(${NUMBER})\s*`, "i").exec(rest);
	const size = positive(head?.[2]);
	if (!head || size === null) {
		return bad(
			"should be square, hex, triangle or dots and a cell size, such as square 70, square 5 ft, dots 5 mm, triangle 1 in dots or hex 1 mi offset 10,5 angle 12."
		);
	}
	rest = rest.slice(head[0].length);
	let angle = 0;
	const turned = new RegExp(String.raw`\s*\b(?:angle|turned|rotated)\s+(${NUMBER})\s*(?:°|deg(?:rees)?)?$`, "i").exec(rest);
	if (turned) {
		angle = normalAngle(Number(turned[1]));
		rest = rest.slice(0, turned.index);
	}
	let offset: Point = { x: 0, y: 0 };
	const at = /\s*\boffset\s+(.+)$/i.exec(rest);
	if (at) {
		const read = readPoint(at[1]);
		if ("problem" in read) return bad(`has an offset that ${read.problem}`);
		offset = read.value;
		rest = rest.slice(0, at.index);
	}
	// "dots" after the size draws the corners as dots: before or after which way hexes point.
	let dots = false;
	const dotted = (): void => {
		const m = /\s*\bdots?$/i.exec(rest);
		if (m) {
			dots = true;
			rest = rest.slice(0, m.index);
		}
	};
	dotted();
	let orientation: Grid["orientation"] = "flat";
	const turn = /\s*\b(flat|pointy)$/i.exec(rest);
	if (turn) {
		orientation = turn[1].toLowerCase() as Grid["orientation"];
		rest = rest.slice(0, turn.index);
	}
	dotted();
	const unit = rest.trim();
	let kind = head[1].toLowerCase().replace(/^dot$/, "dots").replace(/^triangles$/, "triangle") as Grid["kind"];
	// Squares as dots are dot paper, a kind of its own.
	if (dots && kind === "square") kind = "dots";
	const grid: Grid = { kind, size, unit: unit.toLowerCase() === "px" ? "" : unit, orientation, offset, angle };
	if (dots && (kind === "hex" || kind === "triangle")) grid.dots = true;
	return ok(grid);
}

/** An angle in degrees, from -180 (left out) to 180, rounded to a hundredth. */
export function normalAngle(degrees: number): number {
	if (!Number.isFinite(degrees)) return 0;
	let a = degrees % 360;
	if (a > 180) a -= 360;
	if (a <= -180) a += 360;
	return Math.round(a * 100) / 100 || 0;
}

/**
 * "150% to 400%", "from 150%", "up to 80%": the zooms something shows at. The % can
 * be left off; "150%-400%" reads too.
 */
export function readZoomRange(value: unknown): Read<ZoomRange> {
	const text = typeof value === "string" ? value.trim().toLowerCase() : typeof value === "number" ? `from ${value}` : "";
	const pct = String.raw`(${NUMBER.replace("-?", "")})\s*%?`;
	const both = new RegExp(String.raw`^${pct}\s*(?:to|-|–)\s*${pct}$`).exec(text);
	const from = new RegExp(String.raw`^(?:from|above|over)\s+${pct}$`).exec(text);
	const upTo = new RegExp(String.raw`^(?:up to|below|under)\s+${pct}$`).exec(text);
	const fraction = (n: string | undefined): number | null => {
		const v = positive(n);
		return v === null ? null : v / 100;
	};
	let range: ZoomRange | null = null;
	if (both) range = { min: fraction(both[1]), max: fraction(both[2]) };
	else if (from) range = { min: fraction(from[1]), max: null };
	else if (upTo) range = { min: null, max: fraction(upTo[1]) };
	if (!range || (both && (range.min === null || range.max === null)) || (from && range.min === null) || (upTo && range.max === null)) {
		return bad("should be the zooms it shows at, such as 150% to 400%, from 150% or up to 80%.");
	}
	if (range.min !== null && range.max !== null && range.min >= range.max) return bad("starts at a higher zoom than it ends.");
	return ok(range);
}

/** Whether something with this range shows at a zoom. */
export function inZoomRange(range: ZoomRange | null, zoom: number): boolean {
	if (!range) return true;
	// A little give, so a range ending at 100% still shows at exactly 100%.
	return (range.min === null || zoom >= range.min - 1e-6) && (range.max === null || zoom <= range.max + 1e-6);
}

/**
 * "lucide:anchor", "glyph:Pathfinder Icons:", "image:Icons/tower.png", "emoji:🔥". A
 * bare name is taken as one of Obsidian's icons, and a bare emoji as an emoji. An
 * image is any picture file, SVG or raster; "svg:" is read the same way, as the first
 * designs wrote it.
 */
export function readIcon(value: unknown): Read<LandmarkIcon> {
	const text = typeof value === "string" ? value.trim() : "";
	if (!text) return bad("is empty.");
	const colon = text.indexOf(":");
	const kind = colon > 0 ? text.slice(0, colon).toLowerCase() : "";
	const rest = colon > 0 ? text.slice(colon + 1) : text;
	switch (kind) {
		case "lucide":
			return rest.trim() ? ok({ kind: "lucide", name: rest.trim().replace(/^lucide-/, "") }) : bad("names no icon after lucide:.");
		case "image":
		case "svg": {
			const path = rest.trim();
			if (!path) return bad(`names no file after ${kind}:.`);
			if (!isPicture(path)) return bad(`names ${path}, which isn't a picture: use a ${PICTURE_EXTENSIONS.map((e) => `.${e}`).join(", ")} file.`);
			return ok({ kind: "image", path });
		}
		case "emoji":
			return rest.trim() ? ok({ kind: "emoji", char: rest.trim() }) : bad("has no emoji after emoji:.");
		case "glyph": {
			// The character comes last, and may itself be a colon.
			const split = rest.lastIndexOf(":", rest.length - 2);
			const font = split > 0 ? rest.slice(0, split).trim() : "";
			const char = split > 0 ? rest.slice(split + 1) : "";
			return font && char ? ok({ kind: "glyph", font, char }) : bad("should be glyph:, a font, a colon and a character, such as glyph:Pathfinder Icons:.");
		}
	}
	if (/^[a-z0-9-]+$/i.test(text)) return ok({ kind: "lucide", name: text.replace(/^lucide-/, "") });
	if (/\p{Extended_Pictographic}/u.test(text)) return ok({ kind: "emoji", char: text });
	return bad("should be lucide:, glyph:, image: or emoji: and what to show, such as lucide:anchor.");
}

/**
 * Whether text reads as a CSS color: #3a5a8a, a name such as black, rgb(…) and hsl(…),
 * or a variable, such as a palette color, var(--anvil-color-ink, #2a2118), or a
 * theme's, var(--text-muted). A variable's fallback must be a color too.
 */
export function isColor(text: string): boolean {
	const variable = /^var\(\s*--[a-z0-9_-]+\s*(?:,(.*))?\)$/i.exec(text);
	if (variable) return variable[1] === undefined || isColor(variable[1].trim());
	return /^#[0-9a-f]{3,8}$/i.test(text) || /^[a-z]+$/i.test(text) || /^(rgb|hsl)a?\(.*\)$/i.test(text);
}

/** A zoom, as "200%" or as a number where 1 is 100%. */
export function readZoomLevel(value: unknown): Read<number> {
	if (typeof value === "number") return Number.isFinite(value) && value > 0 ? ok(value) : bad("should be a zoom above 0, such as 200%.");
	const match = typeof value === "string" ? /^\s*(\d+(?:\.\d+)?)\s*(%?)\s*$/.exec(value) : null;
	const n = match ? Number(match[1]) / (match[2] ? 100 : 1) : NaN;
	return n > 0 ? ok(n) : bad("should be a zoom, such as 200%.");
}

/** "open" or "resolved", with other words people use for them: to do, done, fixed, closed. */
/** A landmark's own pin size: small, medium or large (s, m and l will do). */
export function readPinSize(value: unknown): Read<PinSize> {
	const word = typeof value === "string" ? value.trim().toLowerCase() : "";
	const size = ({ s: "small", m: "medium", l: "large" } as Record<string, PinSize>)[word] ?? word;
	return size === "small" || size === "medium" || size === "large" ? ok(size) : bad("should be small, medium or large.");
}

/** "circle", "map pin", "Triangle up", "down triangle", "rhombus": a pin shape, or null. */
export function readPinShape(value: unknown): PinShape | null {
	const words = typeof value === "string" ? value.trim().toLowerCase().split(/[\s_-]+/).filter(Boolean) : [];
	const down = words.includes("down");
	const word = words.filter((w) => w !== "up" && w !== "down" && w !== "pointing").join(" ");
	const shape = (
		{
			round: "round",
			circle: "round",
			teardrop: "teardrop",
			drop: "teardrop",
			pin: "teardrop",
			"map pin": "teardrop",
			marker: "teardrop",
			square: "square",
			box: "square",
			diamond: "diamond",
			rhombus: "diamond",
			triangle: "triangle",
		} as Record<string, PinShape>
	)[word];
	if (!shape) return null;
	if (shape === "triangle") return down ? "triangle-down" : "triangle";
	return down ? null : shape;
}

/** A landmark's own pin shape: round, teardrop, square, diamond, triangle or triangle-down. */
export function readLandmarkPinShape(value: unknown): Read<PinShape> {
	const shape = readPinShape(value);
	return shape ? ok(shape) : bad("should be round, teardrop, square, diamond, triangle or triangle-down.");
}

export function readStatus(value: unknown): Read<ReviewStatus> {
	const word = typeof value === "string" ? value.trim().toLowerCase() : typeof value === "boolean" ? (value ? "resolved" : "open") : "";
	if (["open", "todo", "to do", "new", "unresolved"].includes(word)) return ok("open");
	if (["resolved", "done", "fixed", "closed"].includes(word)) return ok("resolved");
	return bad("should be open or resolved.");
}
