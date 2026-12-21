// Generated from anvil-kit 1.13.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * What Anvil-Tools offers the rest of the suite.
 *
 * Version 1. Adding a method keeps the version; removing or changing one raises it.
 */

import type { Component } from "obsidian";
import type { GlyphListResult } from "../glyphs";
import type { AnvilApi } from "../registry";

export const TOOLS_PLUGIN_ID = "anvil-tools";
export const TOOLS_API_VERSION = 1;

/** Module ids, so a caller asking about one doesn't depend on a typed string. */
export const TOOLS_MODULES = {
	foldProperties: "fold-properties",
	fonts: "fonts",
} as const;

/** One face of an installed font: what CSS asks for to get it. */
export interface FontFaceSummary {
	/** "400", or "100 900" for a variable font covering a range. */
	weight: string;
	style: "normal" | "italic";
}

/** A font family in the Import fonts tool's library, every face of it. */
export interface FontFamilySummary {
	family: string;
	faces: FontFaceSummary[];
}

/** A font file for the Import fonts tool to install, with what it is. */
export interface FontToInstall {
	family: string;
	/** "400", or "100 900" for a variable font. */
	weight: string;
	style: "normal" | "italic";
	/** What its license allows, if known: installable, editable, preview, restricted. */
	embedding?: string;
	/** A name for the file, such as "Lora-Bold.woff2". */
	fileName: string;
	data: ArrayBuffer;
}

/** What installFonts did, by family. */
export interface InstalledFonts {
	added: string[];
	/** Already installed under that name from a different file: left as it was. */
	kept: string[];
	/** Not fonts Obsidian can use. */
	unusable: string[];
}

/** See AnvilToolsApi.propertiesOnOpen. */
export type PropertiesOnOpen = "fold" | "open";

export interface ToolModuleSummary {
	id: string;
	name: string;
	/** Whether the user has it switched on. */
	on: boolean;
}

export interface AnvilToolsApi extends AnvilApi {
	/** Every module, on or off, in the order the settings list them. */
	modules(): ToolModuleSummary[];

	isOn(moduleId: string): boolean;

	/**
	 * What Anvil-Tools decides for this note's properties as it opens:
	 * - "fold": it folds them. A plugin that would fold them too leaves the job to it,
	 *   so the user sees it done once.
	 * - "open": the user wants them left open (a note's own `fold-properties: false`,
	 *   say). A plugin that would fold them leaves them open as well.
	 * - undefined: not Anvil-Tools' call. Other plugins follow their own settings.
	 *
	 * Ask once the note's properties are drawn, about 150 ms after it opens: the answer
	 * can depend on the view the note opened in, which isn't settled before then.
	 */
	propertiesOnOpen(path: string): Promise<PropertiesOnOpen | undefined>;

	/**
	 * The font families the Import fonts tool has installed, registered in every window so any
	 * CSS can name them. Empty while the Import fonts tool is off.
	 */
	fonts(): FontFamilySummary[];

	/**
	 * Calls back when fonts are added, changed or removed. `renamed` maps a family that
	 * no longer exists to the one it became, so a plugin naming it can follow.
	 */
	onFontsChanged(callback: (renamed: Record<string, string>) => void, owner: Component): void;

	/**
	 * Installs fonts, as importing them in the Import fonts tool would: a face already
	 * installed from the same file is skipped, and one installed from a different file
	 * is kept as it is, never replaced. Null while the Import fonts tool is off.
	 *
	 * Optional: Anvil-Tools 0.1.0 doesn't have it.
	 */
	installFonts?(fonts: FontToInstall[]): Promise<InstalledFonts | null>;

	/**
	 * The Anvil folder, as set in Anvil-Tools' settings: where every Anvil plugin keeps
	 * the files it makes. Other plugins follow it unless the user turns that off.
	 *
	 * Optional, like the two below: Anvil-Tools before 1.0.0 doesn't have them.
	 */
	anvilFolder?(): string;
	/**
	 * Sets the Anvil folder, as changing it in Anvil-Tools' settings would: Anvil-Tools
	 * moves its own files there, and onAnvilFolderChanged tells every follower, which
	 * moves its own.
	 */
	setAnvilFolder?(folder: string): Promise<void>;
	/**
	 * Calls back when the Anvil folder changes, in these settings or from another
	 * device, with where it was. `moved` is false for a change that came by Sync: the
	 * files came with it, or will, so a follower should not move its own.
	 */
	onAnvilFolderChanged?(
		callback: (folder: string, from: string, moved: boolean) => void,
		owner: Component
	): void;
	/** Calls back when a module is switched on or off, or its settings change. */
	onModulesChanged(callback: () => void, owner: Component): void;

	/**
	 * Every character a font has, with the names the font gives them, for the glyph
	 * picker (GlyphPickerModal): or why they can't be listed. `font` is a family name or
	 * var(--font-…), as the font picker saves it; `doc` is the document the picker is
	 * in, whose styles say which fonts are loaded.
	 *
	 * Optional: Anvil-Tools before 1.5.0 doesn't have it.
	 */
	glyphsOf?(font: string, doc: Document): Promise<GlyphListResult>;
}
