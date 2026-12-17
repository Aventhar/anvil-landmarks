/**
 * Where the viewer looks: the sums behind zooming and panning. Plain code, no DOM,
 * so all of it can be tested directly.
 *
 * A camera maps picture pixels to screen pixels within the viewer:
 * screen = picture × zoom + offset.
 */

import { Point, Size } from "../scene/types";

export interface Camera {
	x: number;
	y: number;
	zoom: number;
}

export interface ZoomLimits {
	min: number;
	max: number;
}

/** Room left around a fitted picture, in screen pixels. */
export const FIT_MARGIN = 16;

/** The camera that shows the whole picture, centered. */
export function fit(picture: Size, view: Size, margin = FIT_MARGIN): Camera {
	const width = Math.max(view.width - 2 * margin, 1);
	const height = Math.max(view.height - 2 * margin, 1);
	const zoom = Math.min(width / picture.width, height / picture.height);
	return centered(picture, view, zoom);
}

/** The picture at this zoom, centered in the view. */
export function centered(picture: Size, view: Size, zoom: number): Camera {
	return {
		x: (view.width - picture.width * zoom) / 2,
		y: (view.height - picture.height * zoom) / 2,
		zoom,
	};
}

/**
 * How far out and in the view goes: out to half the fitted size (or half of 100%, for
 * a picture smaller than the view), in to 800%, or twice the fitted size for a tiny
 * picture.
 */
export function zoomLimits(picture: Size, view: Size): ZoomLimits {
	const fitted = fit(picture, view).zoom;
	return { min: Math.min(fitted, 1) / 2, max: Math.max(8, fitted * 2) };
}

export function clampZoom(zoom: number, limits: ZoomLimits): number {
	return Math.min(Math.max(zoom, limits.min), limits.max);
}

export function toPicture(camera: Camera, screen: Point): Point {
	return { x: (screen.x - camera.x) / camera.zoom, y: (screen.y - camera.y) / camera.zoom };
}

export function toScreen(camera: Camera, picture: Point): Point {
	return { x: picture.x * camera.zoom + camera.x, y: picture.y * camera.zoom + camera.y };
}

/** Zooms to `zoom`, keeping the picture point under `at` (a screen point) where it is. */
export function zoomAt(camera: Camera, zoom: number, at: Point): Camera {
	const fixed = toPicture(camera, at);
	return { x: at.x - fixed.x * zoom, y: at.y - fixed.y * zoom, zoom };
}

export function pan(camera: Camera, dx: number, dy: number): Camera {
	return { ...camera, x: camera.x + dx, y: camera.y + dy };
}

/**
 * Stops the picture at the viewer's edges. Along each axis, a picture bigger than the
 * view can't be pulled in past its own edge, so there's never empty space beside it;
 * a picture smaller than the view stays wholly inside it, free to move.
 */
export function keepInView(camera: Camera, picture: Size, view: Size): Camera {
	const along = (offset: number, shown: number, room: number): number =>
		shown >= room ? Math.min(Math.max(offset, room - shown), 0) : Math.min(Math.max(offset, 0), room - shown);
	return {
		zoom: camera.zoom,
		x: along(camera.x, picture.width * camera.zoom, view.width),
		y: along(camera.y, picture.height * camera.zoom, view.height),
	};
}

/** A wheel turn as a zoom factor: smooth for trackpads, a fixed step for a mouse's notches. */
export function wheelFactor(deltaY: number, deltaMode: number): number {
	const pixels = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
	return Math.exp(-pixels * 0.002);
}

/** "125%". */
export function zoomLabel(zoom: number): string {
	const percent = zoom * 100;
	return `${percent < 10 ? percent.toFixed(1) : Math.round(percent)}%`;
}
