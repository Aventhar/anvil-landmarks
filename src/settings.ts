/**
 * Anvil-Landmarks' saved settings, and reading older or damaged ones. Settings grow
 * with the build steps (units, travel modes, the Anvil folder); each new one gets a
 * default here, and `dataVersion` rises only when an old value needs changing.
 * Plain code, no Obsidian.
 */

import { DEFAULT_ANVIL_FOLDER, cleanAnvilFolder } from "./kit/folders";

/** Where the scene editor opens, as in Anvil-Layouts: over the workspace, in a window, or in a tab. */
export type EditorMode = "modal" | "window" | "tab";

const EDITOR_MODES: EditorMode[] = ["modal", "window", "tab"];

/** Where a scene's toolbar sits: over the picture, or in a strip above or below it. */
export type ToolbarPlace = "over" | "above" | "below";

const TOOLBAR_PLACES: ToolbarPlace[] = ["over", "above", "below"];

export const DATA_VERSION = 1;

export interface LandmarksData {
	dataVersion: number;
	editorMode: EditorMode;
	toolbar: ToolbarPlace;
	/** Follow Anvil-Tools' Anvil folder, as SUITE.md asks of every plugin. On by default. */
	useToolsFolder: boolean;
	/** The Anvil folder: Anvil-Tools' while following it, else this plugin's own. */
	folder: string;
}

export function defaultData(): LandmarksData {
	return { dataVersion: DATA_VERSION, editorMode: "modal", toolbar: "over", useToolsFolder: true, folder: DEFAULT_ANVIL_FOLDER };
}

/** Saved settings as this version reads them: anything missing or unknown gets its default. */
export function migrateData(saved: unknown): LandmarksData {
	const data = defaultData();
	if (typeof saved !== "object" || saved === null) return data;
	const record = saved as Record<string, unknown>;
	if (EDITOR_MODES.includes(record.editorMode as EditorMode)) data.editorMode = record.editorMode as EditorMode;
	if (TOOLBAR_PLACES.includes(record.toolbar as ToolbarPlace)) data.toolbar = record.toolbar as ToolbarPlace;
	if (typeof record.useToolsFolder === "boolean") data.useToolsFolder = record.useToolsFolder;
	data.folder = cleanAnvilFolder(record.folder);
	return data;
}
