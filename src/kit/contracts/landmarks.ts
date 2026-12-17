// Generated from anvil-kit 1.5.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * What Anvil-Landmarks offers the rest of the suite.
 *
 * Kept here, not in the plugin, so another plugin can type against it without
 * depending on the Anvil-Landmarks repo. The plugin implements this interface; the
 * compiler holds the two together.
 *
 * Version 1. Adding a method keeps the version; removing or changing one raises it.
 */

import type { Component } from "obsidian";
import type { AnvilApi } from "../registry";

export const LANDMARKS_PLUGIN_ID = "anvil-landmarks";
export const LANDMARKS_API_VERSION = 1;

/** The code block language a scene, or a window onto one, is written in. */
export const LANDMARKS_BLOCK_LANGUAGE = "anvil-landmarks";

/** Ways to study a scene, which a window can open straight into. */
export type LandmarksStudyMode = "reveal" | "where" | "what";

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
	/** How tall the window is, in pixels. Left out, the scene's own height. */
	height?: number | null;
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
