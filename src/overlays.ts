/**
 * Overlays: small pictures of the user's own, and the scale bar, fixed to the view
 * rather than the picture. Each keeps its place from a corner, so it stays put as the
 * view changes size, and its size on screen at any zoom. Reading and writing their
 * places, and working out the scale bar. Plain code, no Obsidian.
 */

import { Corner, Overlay, Point, Size } from "./scene/types";

export const CORNERS: Corner[] = ["top left", "top right", "bottom left", "bottom right"];

/** Where an overlay sits when its place doesn't say: this far in from its corner. */
export const DEFAULT_OFFSET: Point = { x: 16, y: 16 };
/** A picture's width when it doesn't say. */
export const DEFAULT_OVERLAY_WIDTH = 96;
/** The scale bar's longest when it doesn't say. */
export const DEFAULT_SCALE_BAR_WIDTH = 160;

type Read<T> = { value: T } | { problem: string };

/** "top right", "bottom left 12, 40": a corner, and how far in from it. */
export function readOverlayPlace(value: unknown): Read<{ corner: Corner; offset: Point }> {
	const text = typeof value === "string" ? value.trim().toLowerCase().replace(/[-_]/g, " ").replace(/\s+/g, " ") : "";
	const match = /^(top|bottom) (left|right)(?: (-?\d+(?:\.\d+)?)\s*,?\s*(-?\d+(?:\.\d+)?))?$/.exec(text);
	if (!match) return { problem: "should be a corner, and how far in from it if not 16, 16: top right, or bottom left 12, 40." };
	const corner = `${match[1]} ${match[2]}` as Corner;
	const offset = match[3] === undefined ? { ...DEFAULT_OFFSET } : { x: Number(match[3]), y: Number(match[4]) };
	return { value: { corner, offset } };
}

/** An overlay's place as the block writes it. */
export function overlayPlaceText(overlay: Pick<Overlay, "corner" | "offset">): string {
	const { x, y } = overlay.offset;
	const round = (n: number): string => String(Math.round(n));
	return x === DEFAULT_OFFSET.x && y === DEFAULT_OFFSET.y ? overlay.corner : `${overlay.corner} ${round(x)}, ${round(y)}`;
}

/** A box within the view: its top left and size, in screen pixels. */
export interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

/**
 * How far to move a box so it lies wholly inside the view: nothing when it already does.
 * One bigger than the view along a side lines up with the view's top or left edge.
 */
export function shiftInside(box: Box, view: Size): Point {
	const along = (start: number, size: number, room: number): number => (start + size > room ? room - size - start : 0);
	const x = along(box.x, box.width, view.width);
	const y = along(box.y, box.height, view.height);
	// Past the far edge first, then the near edge wins, so a box too big for the view starts at its top left.
	return { x: Math.max(x, -box.x), y: Math.max(y, -box.y) };
}

/** The box moved the least it can to lie inside the view. */
export function keepBoxInside(box: Box, view: Size): Box {
	const shift = shiftInside(box, view);
	return { ...box, x: box.x + shift.x, y: box.y + shift.y };
}

/**
 * Where an overlay dropped at `box` (its top left and size, within a view of `view`)
 * keeps its place from: the nearest corner, and how far in from it. Dropped partly
 * past an edge, it's kept inside the view.
 */
export function placeFromBox(dropped: Box, view: Size): { corner: Corner; offset: Point } {
	const box = keepBoxInside(dropped, view);
	const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
	const right = middle.x > view.width / 2;
	const bottom = middle.y > view.height / 2;
	const corner = `${bottom ? "bottom" : "top"} ${right ? "right" : "left"}` as Corner;
	const offset = {
		x: Math.max(0, Math.round(right ? view.width - (box.x + box.width) : box.x)),
		y: Math.max(0, Math.round(bottom ? view.height - (box.y + box.height) : box.y)),
	};
	return { corner, offset };
}

/**
 * The scale bar at a zoom: the longest round length (1, 2 or 5 of a power of ten)
 * that fits in `maxWidth` screen pixels, and how wide that is. `perPixel` is how much
 * of the unit one picture pixel is. Null when nothing fits.
 */
export function scaleBar(perPixel: number, zoom: number, maxWidth: number): { amount: number; width: number } | null {
	if (!(perPixel > 0) || !(zoom > 0) || !(maxWidth > 0)) return null;
	const perScreenPixel = perPixel / zoom;
	const most = maxWidth * perScreenPixel;
	const power = Math.pow(10, Math.floor(Math.log10(most)));
	const amount = [5, 2, 1].map((step) => step * power).find((a) => a <= most + 1e-12) ?? power;
	const rounded = Number(amount.toPrecision(6));
	return { amount: rounded, width: rounded / perScreenPixel };
}
