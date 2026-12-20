// Generated from anvil-kit 1.9.2. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * What Anvil-Landmarks offers the rest of the suite.
 *
 * Kept here, not in the plugin, so another plugin can type against it without
 * depending on the Anvil-Landmarks repo. The plugin implements this interface; the
 * compiler holds the two together.
 *
 * Version 2. Adding a method keeps the version; removing or changing one raises it.
 * Version 2 replaced the window's `height` with `viewSize` and `align`; kit 1.7.0
 * added `tour` and `compare`, which keeps it version 2.
 */

import type { Component } from "obsidian";
import type { AnvilApi } from "../registry";

export const LANDMARKS_PLUGIN_ID = "anvil-landmarks";
export const LANDMARKS_API_VERSION = 2;

/** The code block language a scene, or a window onto one, is written in. */
export const LANDMARKS_BLOCK_LANGUAGE = "anvil-landmarks";

/** Ways to study a scene, which a window can open straight into. */
export type LandmarksStudyMode = "reveal" | "where" | "what";

/** Where a window narrower than its note sits. */
export type LandmarksAlign = "left" | "center" | "right";

/**
 * A window onto a scene: what a window block says, as `show:`, `focus:` and the rest.
 * Only `show` is needed.
 */
export interface SceneWindowSpec {
	/** The note holding the scene, as a link or a path: "[[Saltmarsh]]". Its first scene is shown. */
	show: string;
	/** A landmark to center on and light up, by its id, label or another of its names. */
	focus?: string;
	/** 1 is 100%. Left out, the picture fits the window. */
	zoom?: number | null;
	/** A view of the scene, by name: its layers, and its overlays if it chooses them. */
	view?: string;
	/** Opens study mode, this way of studying chosen. */
	study?: LandmarksStudyMode | null;
	/**
	 * The window's size, written as in a block's `view-size:`: "640 x 320" in pixels,
	 * kept to that shape and shrunk to fit, or "60% x 400", a share of the note's width
	 * and a height in pixels. Left out, the scene's own.
	 */
	viewSize?: string | null;
	/** Where the window sits when it's narrower than the note. Left out, centered. */
	align?: LandmarksAlign | null;
	/** Opens on a tour of the scene's, by name, at its first stop. */
	tour?: string | null;
	/**
	 * Opens before/after, written as in a block's `compare:`: "Old map | New map", each
	 * side a view, a layer, or "Picture alone". Left out, the scene's own, if any.
	 */
	compare?: string | null;
}

export interface AnvilLandmarksApi extends AnvilApi {
	/**
	 * Draws a window onto a scene into an element, resolving `show` from the note at
	 * sourcePath. It stays live, redrawing when the scene or its landmarks change,
	 * until `owner` unloads. What can't be shown (no such note, no scene in it) is
	 * said in the element instead.
	 */
	render(el: HTMLElement, spec: SceneWindowSpec, sourcePath: string, owner: Component): void;
}
