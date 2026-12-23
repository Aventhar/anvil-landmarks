// Generated from anvil-kit 1.17.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * What Anvil-Layouts offers the rest of the suite.
 *
 * Kept here, not in the plugin, so another plugin can type against it without
 * depending on the Anvil-Layouts repo. The plugin implements this interface; the
 * compiler holds the two together.
 *
 * Version 1. Adding a method keeps the version; removing or changing one raises it.
 */

import type { Component } from "obsidian";
import type { AnvilApi } from "../registry";

export const LAYOUTS_PLUGIN_ID = "anvil-layouts";
export const LAYOUTS_API_VERSION = 1;

/** The code block language a layout block is written in. */
export const LAYOUTS_BLOCK_LANGUAGE = "anvil-layouts";

export interface LayoutSummary {
	id: string;
	name: string;
	description?: string;
}

/** The note-side settings of one layout block: which layout, and its free text. */
export interface LayoutBlockSpec {
	layout: string;
	/** Block name → markdown, as under `blocks:` in a note. */
	blocks?: Record<string, string>;
}

export interface AnvilLayoutsApi extends AnvilApi {
	/** Every saved layout, in the user's order. */
	listLayouts(): LayoutSummary[];

	/**
	 * A layout as its .layout.json export would hold it: a deep copy, so changing
	 * it changes nothing. Its inner format belongs to Anvil-Layouts and is versioned
	 * by its own `schemaVersion`; treat it as opaque unless you check that.
	 */
	getLayout(id: string): (LayoutSummary & { schemaVersion: number }) | null;

	/** The markdown for a layout block, ready to put in a note. */
	blockMarkdown(spec: LayoutBlockSpec): string;

	/**
	 * Draws a layout into an element, reading properties and sections from the note
	 * at sourcePath. It stays live, redrawing when the layout or the note changes,
	 * until `owner` unloads.
	 */
	render(el: HTMLElement, spec: LayoutBlockSpec, sourcePath: string, owner: Component): void;

	/**
	 * Calls back with a layout's id whenever one is saved, imported or deleted,
	 * until `owner` unloads.
	 */
	onLayoutChanged(callback: (id: string) => void, owner: Component): void;
}
