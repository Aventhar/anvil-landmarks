/**
 * Grid layers: square, hex and dot grids worked out over a picture, as lines to draw,
 * coordinates for the cells, and points to snap to. Plain code, no Obsidian, so it's
 * tested on its own; the viewer draws what this works out.
 *
 * A square grid's offset is a cell's corner; a hex grid's is a cell's centre. A hex's
 * size is across its flat sides: from a cell's centre to its neighbour's, so a "1 mile
 * hex" is a mile across.
 */

import { Grid, Point, Scene, Size } from "../scene/types";
import { Units } from "../measure/units";

/** Beyond this many cells a grid is too fine to draw: the picture would be all lines. */
export const MAX_CELLS = 40000;
/** Beyond this many cells, coordinates aren't written: they'd be too small to read. */
export const MAX_LABELS = 5000;

/**
 * A grid's cell size in picture pixels: as written, or a length through the scene's
 * scale ("5 ft" on a scene of 40 px = 1 ft is 200 px). A problem when a length can't
 * be turned into pixels.
 */
export function gridPixels(grid: Grid, scene: Pick<Scene, "scale">, units: Units): { pixels: number } | { problem: string } {
	if (!grid.unit) return { pixels: grid.size };
	const { scale } = scene;
	if (!scale) return { problem: `is ${grid.size} ${grid.unit} a cell, but the scene has no scale to measure that by.` };
	const perUnit = scale.pixels / scale.amount;
	if (grid.unit === scale.unit) return { pixels: grid.size * perUnit };
	const from = units.find(grid.unit);
	const to = units.find(scale.unit);
	if (!from) return { problem: `is in ${grid.unit}, which isn't a unit this vault knows.` };
	if (!to || from.root !== to.root) return { problem: `is in ${grid.unit}, which doesn't convert to the scale's ${scale.unit}.` };
	return { pixels: ((grid.size * from.factor) / to.factor) * perUnit };
}

const SQRT3 = Math.sqrt(3);

/** Where a hex grid's cells are: how far apart columns and rows are, and how odd ones shift. */
function hexLayout(grid: Grid, s: number): { dx: number; dy: number; shift: "column" | "row"; radius: number } {
	const radius = s / SQRT3;
	// Flat-top: columns 1.5 radii apart, rows a size apart, odd columns half a row down.
	// Pointy-top: rows 1.5 radii apart, columns a size apart, odd rows half a column across.
	return grid.orientation === "flat" ? { dx: 1.5 * radius, dy: s, shift: "column", radius } : { dx: s, dy: 1.5 * radius, shift: "row", radius };
}

/** The centre of hex cell (col, row), from the grid's offset. */
function hexCentre(grid: Grid, s: number, col: number, row: number): Point {
	const { dx, dy, shift } = hexLayout(grid, s);
	const odd = (n: number): number => (((n % 2) + 2) % 2 === 1 ? 0.5 : 0);
	return shift === "column"
		? { x: grid.offset.x + col * dx, y: grid.offset.y + (row + odd(col)) * dy }
		: { x: grid.offset.x + (col + odd(row)) * dx, y: grid.offset.y + row * dy };
}

/** A hex's corners, going round. */
function hexCorners(grid: Grid, s: number, centre: Point): Point[] {
	const { radius } = hexLayout(grid, s);
	const start = grid.orientation === "flat" ? 0 : 30;
	return [0, 1, 2, 3, 4, 5].map((k) => {
		const angle = ((start + 60 * k) * Math.PI) / 180;
		return { x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle) };
	});
}

/** The range of cell indexes that cover the picture, with a cell to spare each side. */
function cellRange(grid: Grid, s: number, picture: Size): { cols: [number, number]; rows: [number, number] } {
	const { dx, dy } = grid.kind !== "hex" ? { dx: s, dy: s } : hexLayout(grid, s);
	return {
		cols: [Math.floor(-grid.offset.x / dx) - 1, Math.ceil((picture.width - grid.offset.x) / dx) + 1],
		rows: [Math.floor(-grid.offset.y / dy) - 1, Math.ceil((picture.height - grid.offset.y) / dy) + 1],
	};
}

export interface GridDrawing {
	/** SVG path data for the lines, and for the heavier ones. */
	lines: string;
	major: string;
	/** Coordinates, each at its cell, and how big to write them, in picture pixels. */
	labels: Array<{ at: Point; text: string }>;
	fontSize: number;
	/** Why coordinates aren't written, or "". */
	labelNote: string;
}

const r = (n: number): string => String(Math.round(n * 100) / 100);

/** "A" … "Z", "AA" …: a column's letters, from 0. */
export function columnLetters(index: number): string {
	let n = index + 1;
	let text = "";
	while (n > 0) {
		const rest = (n - 1) % 26;
		text = String.fromCharCode(65 + rest) + text;
		n = Math.floor((n - 1) / 26);
	}
	return text;
}

/** Two digits, or more when there are more cells: 01, 12, 105. */
const digits = (n: number, width: number): string => String(n).padStart(width, "0");

/**
 * A grid worked out over a picture of the given size, with cells `s` pixels across.
 * A problem when the cells are too small to draw.
 */
export function drawGrid(grid: Grid, s: number, picture: Size, style: { major: number | null; labels: boolean }): GridDrawing | { problem: string } {
	if (!(s > 0)) return { problem: "has no size." };
	const { cols, rows } = cellRange(grid, s, picture);
	const cells = (cols[1] - cols[0]) * (rows[1] - rows[0]);
	if (cells > MAX_CELLS) return { problem: `has cells too small to draw: ${Math.round(s * 10) / 10} pixels across, over ${MAX_CELLS.toLocaleString("en-US")} of them.` };
	const { width: w, height: h } = picture;
	const lines: string[] = [];
	const major: string[] = [];
	const labels: Array<{ at: Point; text: string }> = [];
	const inside = (p: Point): boolean => p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h;

	const heavy = (k: number): boolean => style.major !== null && ((k % style.major) + style.major) % style.major === 0;
	if (grid.kind === "dots") {
		// A dot where squares' corners would be: each a line of no length, drawn round.
		for (let col = cols[0]; col <= cols[1]; col++) {
			const x = grid.offset.x + col * s;
			if (x < 0 || x > w) continue;
			for (let row = rows[0]; row <= rows[1]; row++) {
				const y = grid.offset.y + row * s;
				if (y < 0 || y > h) continue;
				(heavy(col) && heavy(row) ? major : lines).push(`M${r(x)} ${r(y)}h0`);
			}
		}
	} else if (grid.kind === "square") {
		for (let k = cols[0]; k <= cols[1]; k++) {
			const x = grid.offset.x + k * s;
			if (x < 0 || x > w) continue;
			(heavy(k) ? major : lines).push(`M${r(x)} 0V${r(h)}`);
		}
		for (let k = rows[0]; k <= rows[1]; k++) {
			const y = grid.offset.y + k * s;
			if (y < 0 || y > h) continue;
			(heavy(k) ? major : lines).push(`M0 ${r(y)}H${r(w)}`);
		}
	} else {
		// Each cell draws its three upper edges; the cells below draw the rest, so each edge is drawn once.
		const upper = grid.orientation === "flat" ? [3, 4, 5] : [2, 3, 4];
		for (let col = cols[0]; col <= cols[1]; col++) {
			for (let row = rows[0]; row <= rows[1]; row++) {
				const corners = hexCorners(grid, s, hexCentre(grid, s, col, row));
				const [a, b, c] = upper;
				const d = corners[(c + 1) % 6];
				const path = [corners[a], corners[b], corners[c], d];
				if (path.every((p) => p.x < -s || p.y < -s || p.x > w + s || p.y > h + s)) continue;
				lines.push(`M${r(path[0].x)} ${r(path[0].y)}L${path.slice(1).map((p) => `${r(p.x)} ${r(p.y)}`).join("L")}`);
			}
		}
	}

	let labelNote = "";
	if (style.labels) {
		const centres: Array<{ col: number; row: number; at: Point }> = [];
		for (let col = cols[0]; col <= cols[1]; col++) {
			for (let row = rows[0]; row <= rows[1]; row++) {
				const at = grid.kind !== "hex" ? { x: grid.offset.x + (col + 0.5) * s, y: grid.offset.y + (row + 0.5) * s } : hexCentre(grid, s, col, row);
				if (inside(at)) centres.push({ col, row, at });
			}
		}
		if (centres.length > MAX_LABELS) {
			labelNote = "Too many cells to write their coordinates.";
		} else if (centres.length) {
			const firstCol = Math.min(...centres.map((c) => c.col));
			const firstRow = Math.min(...centres.map((c) => c.row));
			const width = Math.max(2, String(Math.max(...centres.map((c) => Math.max(c.col - firstCol, c.row - firstRow) + 1))).length);
			for (const { col, row, at } of centres) {
				const text =
					grid.kind !== "hex"
						? `${columnLetters(col - firstCol)}${row - firstRow + 1}`
						: `${digits(col - firstCol + 1, width)}${digits(row - firstRow + 1, width)}`;
				// Squares: in the top-left corner. Hexes: near the top, as printed hex maps have them.
				const place = grid.kind !== "hex" ? { x: at.x - s * 0.42, y: at.y - s * 0.3 } : { x: at.x, y: at.y - s * 0.3 };
				labels.push({ at: place, text });
			}
		}
	}
	return { lines: lines.join(""), major: major.join(""), labels, fontSize: s * (grid.kind !== "hex" ? 0.16 : 0.15), labelNote };
}

/** The grid point nearest a point: a cell's corner or its centre. */
export function snapToGrid(grid: Grid, s: number, point: Point): Point {
	if (!(s > 0)) return point;
	const candidates: Point[] = [];
	if (grid.kind === "dots") {
		// Dots only: the nearest one.
		const col = Math.round((point.x - grid.offset.x) / s);
		const row = Math.round((point.y - grid.offset.y) / s);
		return { x: Math.round((grid.offset.x + col * s) * 100) / 100, y: Math.round((grid.offset.y + row * s) * 100) / 100 };
	}
	if (grid.kind === "square") {
		const half = s / 2;
		const fx = Math.round((point.x - grid.offset.x) / half);
		const fy = Math.round((point.y - grid.offset.y) / half);
		// Corners and centres are the points on a half-cell lattice whose two indexes are both even or both odd.
		for (const ix of [fx - 1, fx, fx + 1]) {
			for (const iy of [fy - 1, fy, fy + 1]) {
				if (((ix + iy) % 2 + 2) % 2 === 0) candidates.push({ x: grid.offset.x + ix * half, y: grid.offset.y + iy * half });
			}
		}
	} else {
		const { dx, dy } = hexLayout(grid, s);
		const col = Math.round((point.x - grid.offset.x) / dx);
		const row = Math.round((point.y - grid.offset.y) / dy);
		for (let c = col - 1; c <= col + 1; c++) {
			for (let rr = row - 1; rr <= row + 1; rr++) {
				const centre = hexCentre(grid, s, c, rr);
				candidates.push(centre, ...hexCorners(grid, s, centre));
			}
		}
	}
	let best = point;
	let distance = Infinity;
	for (const c of candidates) {
		const d = Math.hypot(c.x - point.x, c.y - point.y);
		if (d < distance) {
			distance = d;
			best = c;
		}
	}
	return { x: Math.round(best.x * 100) / 100, y: Math.round(best.y * 100) / 100 };
}

/**
 * The two handles for lining a grid up with one in the picture: its origin (a
 * square's corner, a hex's centre), and the next cell along, whose distance from it
 * is the size: across for squares and pointy hexes, down for flat hexes.
 */
export function lineUpHandles(grid: Grid, s: number): { origin: Point; next: Point } {
	const origin = { ...grid.offset };
	const down = grid.kind === "hex" && grid.orientation === "flat";
	return { origin, next: down ? { x: origin.x, y: origin.y + s } : { x: origin.x + s, y: origin.y } };
}
