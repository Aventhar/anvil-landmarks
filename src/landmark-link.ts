/**
 * Links to a landmark: obsidian://anvil-landmarks?… opens its scene in the scene's own
 * tab, zoomed in on it and ringed. A block landmark is named by its id, a note landmark
 * by its note's path, and a scene past its note's first by the scene's id.
 */

import { LandmarkShape, Scene, Size, ZoomRange } from "./scene/types";
import { bounds } from "./view/shapes";

export const LINK_ACTION = "anvil-landmarks";

/** What a link names. */
export interface LandmarkLink {
	/** The path of the note holding the scene. */
	sceneNote: string;
	/** The scene's id: "" for the note's first scene. */
	scene: string;
	/** A block landmark's id, or "". */
	landmark: string;
	/** A note landmark's note path, or "". */
	landmarkNote: string;
}

/** The link, for a vault by name. Empty parts are left out. */
export function landmarkLinkUrl(vault: string, link: LandmarkLink): string {
	const parts: Array<[string, string]> = [
		["vault", vault],
		["scene-note", link.sceneNote],
		["scene", link.scene],
		["landmark", link.landmark],
		["landmark-note", link.landmarkNote],
	];
	const query = parts
		.filter(([, value]) => value)
		.map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
		.join("&");
	return `obsidian://${LINK_ACTION}?${query}`;
}

/** What a link asks for, from Obsidian's decoded parameters. Null without a scene note or a landmark. */
export function readLandmarkLink(params: Record<string, string | undefined>): LandmarkLink | null {
	const value = (key: string): string => {
		const found = params[key];
		return typeof found === "string" ? found.trim() : "";
	};
	const link: LandmarkLink = {
		sceneNote: value("scene-note"),
		scene: value("scene"),
		landmark: value("landmark"),
		landmarkNote: value("landmark-note"),
	};
	return link.sceneNote && (link.landmark || link.landmarkNote) ? link : null;
}

/** An id made from a label: lowercase words joined by -, such as "old-mill". */
export function idFromLabel(label: string): string {
	return label
		.normalize("NFKD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "-")
		.replace(/^-+|-+$/g, "");
}

/** An id for a landmark in the scene, from its label, that no other landmark there has. */
export function freeLandmarkId(scene: Scene, label: string): string {
	const base = idFromLabel(label) || "landmark";
	const taken = new Set(scene.landmarks.map((l) => l.id).filter(Boolean));
	if (!taken.has(base)) return base;
	for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** An id for a scene past its note's first, which links need to name it. */
export function sceneIdFor(index: number, taken: string[]): string {
	for (let n = index + 1; ; n++) if (!taken.includes(`scene-${n}`)) return `scene-${n}`;
}

/**
 * The zoom a link opens a landmark at: a point at 100%, an area or path filling most
 * of the view, within the landmark's own zoom range, and never less than the fitted zoom.
 */
export function closeUpZoom(shape: LandmarkShape, range: ZoomRange | null, fitted: number, view: Size): number {
	let zoom = 1;
	if (shape.kind !== "point") {
		const box = bounds(shape.points);
		zoom = Math.min(1, (view.width * 0.6) / Math.max(box.width, 1), (view.height * 0.6) / Math.max(box.height, 1));
	}
	if (range?.min != null) zoom = Math.max(zoom, range.min);
	if (range?.max != null) zoom = Math.min(zoom, range.max);
	return Math.max(zoom, fitted);
}
