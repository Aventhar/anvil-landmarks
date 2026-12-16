/**
 * Anvil-Landmarks' saved settings, and reading older or damaged ones. Settings grow
 * with the build steps (units, travel modes, the Anvil folder); each new one gets a
 * default here, and `dataVersion` rises only when an old value needs changing.
 * Plain code, no Obsidian.
 */

/** Where the scene editor opens, as in Anvil-Layouts: over the workspace, in a window, or in a tab. */
export type EditorMode = "modal" | "window" | "tab";

const EDITOR_MODES: EditorMode[] = ["modal", "window", "tab"];

export const DATA_VERSION = 1;

export interface LandmarksData {
	dataVersion: number;
	editorMode: EditorMode;
}

export function defaultData(): LandmarksData {
	return { dataVersion: DATA_VERSION, editorMode: "modal" };
}

/** Saved settings as this version reads them: anything missing or unknown gets its default. */
export function migrateData(saved: unknown): LandmarksData {
	const data = defaultData();
	if (typeof saved !== "object" || saved === null) return data;
	const record = saved as Record<string, unknown>;
	if (EDITOR_MODES.includes(record.editorMode as EditorMode)) data.editorMode = record.editorMode as EditorMode;
	return data;
}
