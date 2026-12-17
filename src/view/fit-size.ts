/**
 * How big a scene shows in a note when its block sets no height: as wide as the note,
 * as tall as the picture's shape needs, and never taller than the note's pane; then
 * narrower, keeping the shape. Plain code, so it's tested on its own.
 */

import { Size, ViewSize } from "../scene/types";

/** Never shorter than this, however narrow the note. */
export const MIN_FITTED_HEIGHT = 160;

/**
 * The viewer's outer size for a picture: its width, or null for the note's full width,
 * and its height. `room` is the note's width and the pane's height; `frame` is what the
 * viewer adds around the picture's area (its border, and a toolbar strip).
 */
export function fittedSize(picture: Size, room: Size, frame: Size): { width: number | null; height: number } {
	const ratio = picture.height / picture.width;
	const areaWidth = Math.max(0, room.width - frame.width);
	let areaHeight = areaWidth * ratio;
	const tallest = Math.max(MIN_FITTED_HEIGHT, room.height - frame.height);
	let width: number | null = null;
	if (areaHeight > tallest) {
		areaHeight = tallest;
		width = Math.round(areaHeight / ratio + frame.width);
	}
	return { width, height: Math.round(Math.max(MIN_FITTED_HEIGHT, areaHeight + frame.height)) };
}

/**
 * The viewer's outer size for a view-size set in the block. A width in pixels keeps the
 * box's shape, shrinking to fit a narrower note; a share of the note's width keeps
 * its height. Width null is the note's full width.
 */
export function setSize(viewSize: ViewSize, room: Size): { width: number | null; height: number } {
	if (viewSize.widthUnit === "%") {
		return { width: viewSize.width >= 100 ? null : Math.round((room.width * viewSize.width) / 100), height: Math.round(viewSize.height) };
	}
	const width = Math.min(viewSize.width, room.width);
	return { width: Math.round(width), height: Math.round((viewSize.height * width) / viewSize.width) };
}
