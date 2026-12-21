/**
 * Grid layers: square, hex and dot grids worked out over a picture, as lines to draw,
 * coordinates for the cells, and points to snap to. Plain code, no Obsidian, so it's
 * tested on its own; the viewer draws what this works out.
 *
 * A square grid's offset is a cell's corner; a hex grid's is a cell's center; a
 * triangle grid's is a corner. A hex's size is across its flat sides: from a cell's
 * center to its neighbor's, so a "1 mile hex" is a mile across. A triangle's is its side.
 *
 * A grid turned to an angle is worked out unturned, in its own frame about its offset,
 * over the picture's corners turned back; the drawing is then turned as a whole, and
 * points snap in that frame.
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

/** A rectangle in the grid's own frame: what the grid must cover. */
interface Region {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

/** A point turned `degrees` clockwise (on screen, y down) about another. */
export function turned(p: Point, about: Point, degrees: number): Point {
	if (!degrees) return p;
	const a = (degrees * Math.PI) / 180;
	const [c, sn] = [Math.cos(a), Math.sin(a)];
	const dx = p.x - about.x;
	const dy = p.y - about.y;
	return { x: about.x + dx * c - dy * sn, y: about.y + dx * sn + dy * c };
}

/** A picture point in the grid's own, unturned frame. */
export function toGridFrame(grid: Grid, p: Point): Point {
	return turned(p, grid.offset, -grid.angle);
}

/** A point in the grid's own frame, back on the picture. */
function fromGridFrame(grid: Grid, p: Point): Point {
	return turned(p, grid.offset, grid.angle);
}

/** The picture, in the grid's own frame: its corners turned back, and the box round them. */
function localRegion(grid: Grid, picture: Size): Region {
	if (!grid.angle) return { x0: 0, y0: 0, x1: picture.width, y1: picture.height };
	const corners = [
		{ x: 0, y: 0 },
		{ x: picture.width, y: 0 },
		{ x: 0, y: picture.height },
		{ x: picture.width, y: picture.height },
	].map((p) => toGridFrame(grid, p));
	const xs = corners.map((p) => p.x);
	const ys = corners.map((p) => p.y);
	return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** A triangle grid's rows: how far apart, for triangles `s` along a side. */
const triangleRow = (s: number): number => (s * SQRT3) / 2;

/** Where a hex grid's cells are: how far apart columns and rows are, and how odd ones shift. */
function hexLayout(grid: Grid, s: number): { dx: number; dy: number; shift: "column" | "row"; radius: number } {
	const radius = s / SQRT3;
	// Flat-top: columns 1.5 radii apart, rows a size apart, odd columns half a row down.
	// Pointy-top: rows 1.5 radii apart, columns a size apart, odd rows half a column across.
	return grid.orientation === "flat" ? { dx: 1.5 * radius, dy: s, shift: "column", radius } : { dx: s, dy: 1.5 * radius, shift: "row", radius };
}

/** The center of hex cell (col, row), from the grid's offset. */
function hexCenter(grid: Grid, s: number, col: number, row: number): Point {
	const { dx, dy, shift } = hexLayout(grid, s);
	const odd = (n: number): number => (((n % 2) + 2) % 2 === 1 ? 0.5 : 0);
	return shift === "column"
		? { x: grid.offset.x + col * dx, y: grid.offset.y + (row + odd(col)) * dy }
		: { x: grid.offset.x + (col + odd(row)) * dx, y: grid.offset.y + row * dy };
}

/** A hex's corners, going round. */
function hexCorners(grid: Grid, s: number, center: Point): Point[] {
	const { radius } = hexLayout(grid, s);
	const start = grid.orientation === "flat" ? 0 : 30;
	return [0, 1, 2, 3, 4, 5].map((k) => {
		const angle = ((start + 60 * k) * Math.PI) / 180;
		return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
	});
}

/** The range of cell indexes that cover the region, with a cell to spare each side. */
function cellRange(grid: Grid, s: number, region: Region): { cols: [number, number]; rows: [number, number] } {
	const { dx, dy } = grid.kind === "hex" ? hexLayout(grid, s) : grid.kind === "triangle" ? { dx: s, dy: triangleRow(s) } : { dx: s, dy: s };
	return {
		cols: [Math.floor((region.x0 - grid.offset.x) / dx) - 1, Math.ceil((region.x1 - grid.offset.x) / dx) + 1],
		rows: [Math.floor((region.y0 - grid.offset.y) / dy) - 1, Math.ceil((region.y1 - grid.offset.y) / dy) + 1],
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
	/** An SVG transform turning the whole drawing to the grid's angle, or "". */
	transform: string;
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
	const region = localRegion(grid, picture);
	const { x0, y0, x1, y1 } = region;
	const { cols, rows } = cellRange(grid, s, region);
	const cells = (cols[1] - cols[0]) * (rows[1] - rows[0]) * (grid.kind === "triangle" ? 2 : 1);
	if (cells > MAX_CELLS) return { problem: `has cells too small to draw: ${Math.round(s * 10) / 10} pixels across, over ${MAX_CELLS.toLocaleString("en-US")} of them.` };
	const lines: string[] = [];
	const major: string[] = [];
	const labels: Array<{ at: Point; text: string }> = [];
	// On the picture once turned back, for coordinates: the grid's own frame may reach past it.
	const inside = (p: Point): boolean => {
		const q = fromGridFrame(grid, p);
		return q.x >= 0 && q.y >= 0 && q.x <= picture.width && q.y <= picture.height;
	};

	const heavy = (k: number): boolean => style.major !== null && ((k % style.major) + style.major) % style.major === 0;
	if (grid.kind === "dots") {
		// A dot where squares' corners would be: each a line of no length, drawn round.
		for (let col = cols[0]; col <= cols[1]; col++) {
			const x = grid.offset.x + col * s;
			if (x < x0 || x > x1) continue;
			for (let row = rows[0]; row <= rows[1]; row++) {
				const y = grid.offset.y + row * s;
				if (y < y0 || y > y1 || !inside({ x, y })) continue;
				(heavy(col) && heavy(row) ? major : lines).push(`M${r(x)} ${r(y)}h0`);
			}
		}
	} else if (grid.kind === "square") {
		for (let k = cols[0]; k <= cols[1]; k++) {
			const x = grid.offset.x + k * s;
			if (x < x0 || x > x1) continue;
			(heavy(k) ? major : lines).push(`M${r(x)} ${r(y0)}V${r(y1)}`);
		}
		for (let k = rows[0]; k <= rows[1]; k++) {
			const y = grid.offset.y + k * s;
			if (y < y0 || y > y1) continue;
			(heavy(k) ? major : lines).push(`M${r(x0)} ${r(y)}H${r(x1)}`);
		}
	} else if (grid.kind === "triangle" && grid.dots) {
		// A dot at each triangle's corner: on row k they sit at x = ox + (j + k/2)·s.
		const h = triangleRow(s);
		for (let k = rows[0]; k <= rows[1]; k++) {
			const y = grid.offset.y + k * h;
			if (y < y0 || y > y1) continue;
			const first = Math.floor((x0 - grid.offset.x) / s - k / 2);
			const last = Math.ceil((x1 - grid.offset.x) / s - k / 2);
			for (let j = first; j <= last; j++) {
				const x = grid.offset.x + (j + k / 2) * s;
				if (x < x0 || x > x1 || !inside({ x, y })) continue;
				(heavy(k) && heavy(j) ? major : lines).push(`M${r(x)} ${r(y)}h0`);
			}
		}
	} else if (grid.kind === "triangle") {
		// Rows across, and two slants through the same corners: x ∓ (y - oy)/√3 = ox + j·s.
		const h = triangleRow(s);
		for (let k = rows[0]; k <= rows[1]; k++) {
			const y = grid.offset.y + k * h;
			if (y < y0 || y > y1) continue;
			(heavy(k) ? major : lines).push(`M${r(x0)} ${r(y)}H${r(x1)}`);
		}
		const slant = (y: number): number => (y - grid.offset.y) / SQRT3;
		for (const sign of [1, -1]) {
			const at = (y: number, j: number): number => grid.offset.x + j * s + sign * slant(y);
			const ends = [x0 - sign * slant(y0), x1 - sign * slant(y0), x0 - sign * slant(y1), x1 - sign * slant(y1)];
			const first = Math.floor((Math.min(...ends) - grid.offset.x) / s);
			const last = Math.ceil((Math.max(...ends) - grid.offset.x) / s);
			for (let j = first; j <= last; j++) (heavy(j) ? major : lines).push(`M${r(at(y0, j))} ${r(y0)}L${r(at(y1, j))} ${r(y1)}`);
		}
	} else if (grid.dots) {
		// A dot at each hex's corner, drawn once though three hexes share it.
		const seen = new Set<string>();
		for (let col = cols[0]; col <= cols[1]; col++) {
			for (let row = rows[0]; row <= rows[1]; row++) {
				for (const p of hexCorners(grid, s, hexCenter(grid, s, col, row))) {
					if (p.x < x0 || p.y < y0 || p.x > x1 || p.y > y1 || !inside(p)) continue;
					const d = `M${r(p.x)} ${r(p.y)}h0`;
					if (seen.has(d)) continue;
					seen.add(d);
					lines.push(d);
				}
			}
		}
	} else {
		// Each cell draws its three upper edges; the cells below draw the rest, so each edge is drawn once.
		const upper = grid.orientation === "flat" ? [3, 4, 5] : [2, 3, 4];
		for (let col = cols[0]; col <= cols[1]; col++) {
			for (let row = rows[0]; row <= rows[1]; row++) {
				const corners = hexCorners(grid, s, hexCenter(grid, s, col, row));
				const [a, b, c] = upper;
				const d = corners[(c + 1) % 6];
				const path = [corners[a], corners[b], corners[c], d];
				if (path.every((p) => p.x < x0 - s || p.y < y0 - s || p.x > x1 + s || p.y > y1 + s)) continue;
				lines.push(`M${r(path[0].x)} ${r(path[0].y)}L${path.slice(1).map((p) => `${r(p.x)} ${r(p.y)}`).join("L")}`);
			}
		}
	}

	let labelNote = "";
	// Triangles have no coordinates written: there's no one way they're counted.
	if (style.labels && grid.kind !== "triangle") {
		const centers: Array<{ col: number; row: number; at: Point }> = [];
		for (let col = cols[0]; col <= cols[1]; col++) {
			for (let row = rows[0]; row <= rows[1]; row++) {
				const at = grid.kind !== "hex" ? { x: grid.offset.x + (col + 0.5) * s, y: grid.offset.y + (row + 0.5) * s } : hexCenter(grid, s, col, row);
				if (inside(at)) centers.push({ col, row, at });
			}
		}
		if (centers.length > MAX_LABELS) {
			labelNote = "Too many cells to write their coordinates.";
		} else if (centers.length) {
			const firstCol = Math.min(...centers.map((c) => c.col));
			const firstRow = Math.min(...centers.map((c) => c.row));
			const width = Math.max(2, String(Math.max(...centers.map((c) => Math.max(c.col - firstCol, c.row - firstRow) + 1))).length);
			for (const { col, row, at } of centers) {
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
	const transform = grid.angle ? `rotate(${r(grid.angle)} ${r(grid.offset.x)} ${r(grid.offset.y)})` : "";
	return { lines: lines.join(""), major: major.join(""), labels, fontSize: s * (grid.kind !== "hex" ? 0.16 : 0.15), labelNote, transform };
}

/** The grid point nearest a point: a cell's corner or its center. */
export function snapToGrid(grid: Grid, s: number, point: Point): Point {
	if (!(s > 0)) return point;
	if (grid.angle) {
		const snapped = fromGridFrame(grid, snapUnturned(grid, s, toGridFrame(grid, point)));
		return { x: Math.round(snapped.x * 100) / 100, y: Math.round(snapped.y * 100) / 100 };
	}
	return snapUnturned(grid, s, point);
}

/** As snapToGrid, in the grid's own frame. */
function snapUnturned(grid: Grid, s: number, point: Point): Point {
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
		// Corners and centers are the points on a half-cell lattice whose two indexes are both even or both odd.
		for (const ix of [fx - 1, fx, fx + 1]) {
			for (const iy of [fy - 1, fy, fy + 1]) {
				if (((ix + iy) % 2 + 2) % 2 === 0) candidates.push({ x: grid.offset.x + ix * half, y: grid.offset.y + iy * half });
			}
		}
	} else if (grid.kind === "triangle") {
		// Corners: row k, across by half a side each row. Centers: a third of a row in.
		const h = triangleRow(s);
		const row = Math.round((point.y - grid.offset.y) / h);
		for (let k = row - 1; k <= row + 1; k++) {
			const col = Math.round((point.x - grid.offset.x - (k * s) / 2) / s);
			for (let i = col - 1; i <= col + 1; i++) {
				const corner = { x: grid.offset.x + i * s + (k * s) / 2, y: grid.offset.y + k * h };
				candidates.push(corner, { x: corner.x + s / 2, y: corner.y + h / 3 }, { x: corner.x + s, y: corner.y + (2 * h) / 3 });
			}
		}
	} else {
		const { dx, dy } = hexLayout(grid, s);
		const col = Math.round((point.x - grid.offset.x) / dx);
		const row = Math.round((point.y - grid.offset.y) / dy);
		for (let c = col - 1; c <= col + 1; c++) {
			for (let rr = row - 1; rr <= row + 1; rr++) {
				const center = hexCenter(grid, s, c, rr);
				candidates.push(center, ...hexCorners(grid, s, center));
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
 * square's corner, a hex's center), and the next cell along, whose distance from it
 * is the size: across for squares, triangles and pointy hexes, down for flat hexes;
 * turned with the grid.
 */
export function lineUpHandles(grid: Grid, s: number): { origin: Point; next: Point } {
	const origin = { ...grid.offset };
	const next = handleDown(grid) ? { x: origin.x, y: origin.y + s } : { x: origin.x + s, y: origin.y };
	return { origin, next: fromGridFrame(grid, next) };
}

/** Whether the next-cell handle sits below the origin (flat hexes) rather than beside it. */
export const handleDown = (grid: Grid): boolean => grid.kind === "hex" && grid.orientation === "flat";

/**
 * The cell size the next-cell handle gives, dragged to `at`: its distance from the
 * origin along the grid's own (turned) axis.
 */
export function handleSize(grid: Grid, at: Point): number {
	const local = toGridFrame(grid, at);
	return Math.abs(handleDown(grid) ? local.y - grid.offset.y : local.x - grid.offset.x);
}

/** A cell by column and row, counted from the one at the grid's offset. */
export interface Cell {
	col: number;
	row: number;
}

/**
 * The cell a point is in: a square's, the nearest dot's, or the hex whose middle is
 * nearest. Worked out in the grid's own (unturned) frame.
 */
export function cellAt(grid: Grid, s: number, point: Point): Cell {
	const p = toGridFrame(grid, point);
	if (grid.kind === "hex") {
		const { dx, dy } = hexLayout(grid, s);
		const col = Math.round((p.x - grid.offset.x) / dx);
		const row = Math.round((p.y - grid.offset.y) / dy);
		let best: Cell = { col, row };
		let distance = Infinity;
		for (let c = col - 1; c <= col + 1; c++) {
			for (let r2 = row - 1; r2 <= row + 1; r2++) {
				const center = hexCenter(grid, s, c, r2);
				const d = Math.hypot(center.x - p.x, center.y - p.y);
				if (d < distance) {
					distance = d;
					best = { col: c, row: r2 };
				}
			}
		}
		return best;
	}
	const at = grid.kind === "dots" ? Math.round : Math.floor;
	return { col: at((p.x - grid.offset.x) / s), row: at((p.y - grid.offset.y) / s) };
}

/**
 * Hexes from one cell to another, each step into a neighbor. Flat hexes shift odd
 * columns down half a hex, pointy ones odd rows across, as hexCenter places them.
 */
export function hexSteps(grid: Grid, a: Cell, b: Cell): number {
	const odd = (n: number): number => ((n % 2) + 2) % 2;
	const cube = (c: Cell): [number, number, number] => {
		if (grid.orientation === "flat") {
			const x = c.col;
			const z = c.row - (c.col - odd(c.col)) / 2;
			return [x, -x - z, z];
		}
		const x = c.col - (c.row - odd(c.row)) / 2;
		const z = c.row;
		return [x, -x - z, z];
	};
	const [p, q] = [cube(a), cube(b)];
	return (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2])) / 2;
}
