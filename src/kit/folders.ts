// Generated from anvil-kit 1.17.0. Do not edit: change anvil-kit, then run its `npm run sync`.
/**
 * The Anvil folder: one folder in the vault that every Anvil plugin keeps the files it
 * makes in, each kind in a subfolder named for it. Anvil-Tools owns the setting; the
 * other plugins follow it by default (see SUITE.md). Plain code, no Obsidian.
 */

/** The Anvil folder unless the user sets another. */
export const DEFAULT_ANVIL_FOLDER = "Anvil";

/** The subfolders in use, one per kind of file. A new kind gets a new entry. */
export const ANVIL_SUBFOLDERS = {
	/** Earlier versions of files a plugin rewrites, such as the spelling list's. */
	backups: "Backups",
	/** Calendars, one JSON file each (Anvil-Chronicles). */
	calendars: "Calendars",
	/** Spelling list (Anvil-Tools). */
	dictionary: "Dictionary",
	/** Drawing layers of scenes, as SVG (Anvil-Landmarks). */
	drawings: "Drawings",
	/** Exports and packages of every plugin: layouts, fonts, scenes, units. */
	exports: "Exports",
	/** Font files (Anvil-Tools' Import fonts). */
	fonts: "Fonts",
	/** Pictures layouts use (Anvil-Layouts). */
	images: "Images",
	/** The suite's palette of named colors, `palette.json` (anvil-kit's palette store). */
	palettes: "Palettes",
	/** Raster pictures used as glyphs and icons, such as PNG icon sets (Inline glyphs, landmarks). */
	raster: "Raster",
	/** Sample notes and their files, each plugin's in a folder of its own: "Samples/Anvil-Layouts Examples". */
	samples: "Samples",
	/** SVG pictures and icon libraries (Inline glyphs, landmarks). */
	vectors: "Vectors",
} as const;

export type AnvilSubfolder = keyof typeof ANVIL_SUBFOLDERS;

/**
 * An Anvil folder as typed or saved, cleaned: no slashes at the ends, no doubled or
 * back slashes. Empty, or only slashes, gives the default.
 */
export function cleanAnvilFolder(folder: unknown): string {
	const clean = (typeof folder === "string" ? folder : "")
		.trim()
		.replace(/\\/g, "/")
		.replace(/\/{2,}/g, "/")
		.replace(/^\/+|\/+$/g, "");
	return clean || DEFAULT_ANVIL_FOLDER;
}

/** A subfolder of an Anvil folder: "Assets/Anvil" and images → "Assets/Anvil/Images". */
export function anvilSubfolderOf(root: string, kind: AnvilSubfolder): string {
	return `${cleanAnvilFolder(root)}/${ANVIL_SUBFOLDERS[kind]}`;
}
