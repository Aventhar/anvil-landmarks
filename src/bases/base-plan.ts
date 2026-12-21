/**
 * What a Landmarks view in a base shows, worked out before it's drawn: which scene,
 * and which of the base's results are landmarks on it. Plain code, no Obsidian, so
 * it's tested on its own.
 */

import { NoteLandmark, NOTE_PROPERTIES, noteProperties } from "../scene/note-landmark";
import { LandmarkShape, Point } from "../scene/types";
import { readIcon } from "../scene/values";

/** One of the base's results: its note, the scene it's on (by path, if any), and a label from the view's options. */
export interface BaseRow {
	path: string;
	scene: string | null;
	/** From the property the view's options name for labels, or "" for the note's own. */
	label: string;
	/** From the property the view's options name for icons, or "" for the note's own. */
	icon: string;
}

/**
 * The scene to show: the one the view's options name, or else the one most of the
 * results are on (the first by path, when two are level). Null when there's neither.
 */
export function chooseScene(rows: BaseRow[], chosen: string | null): string | null {
	if (chosen) return chosen;
	const counts = new Map<string, number>();
	for (const row of rows) if (row.scene) counts.set(row.scene, (counts.get(row.scene) ?? 0) + 1);
	let best: string | null = null;
	for (const [scene, count] of [...counts].sort(([a], [b]) => a.localeCompare(b))) {
		if (best === null || count > (counts.get(best) ?? 0)) best = scene;
	}
	return best;
}

/**
 * The scene's note landmarks that are among the results, in the scene's order, each
 * with its label and icon from the view's options when it has them (an icon that
 * can't be read leaves the note's own). The rest of the scene's notes are filtered
 * out, as the base says.
 */
export function baseNotes(sceneNotes: NoteLandmark[], rows: BaseRow[]): NoteLandmark[] {
	const byPath = new Map(rows.map((row) => [row.path, row]));
	return sceneNotes
		.filter((note) => byPath.has(note.note))
		.map((note) => {
			const row = byPath.get(note.note);
			const label = row?.label.trim();
			const icon = row?.icon.trim() ? readIcon(row.icon.trim()) : null;
			return {
				...note,
				...(label ? { label } : {}),
				...(icon && "value" in icon ? { icon: icon.value } : {}),
			};
		});
}

/** How many results aren't shown: on another scene, on none, or not placed. Said under the view. */
export function notShown(rows: BaseRow[], shown: NoteLandmark[]): number {
	const on = new Set(shown.map((n) => n.note));
	return rows.filter((row) => !on.has(row.path)).length;
}

/** The properties a note made by clicking on the scene starts with. */
export function newNoteProperties(sceneLink: string, at: Point): Record<string, unknown> {
	return { [NOTE_PROPERTIES.on]: sceneLink, [NOTE_PROPERTIES.at]: [Math.round(at.x), Math.round(at.y)] };
}

/** A property's value as a label: a link shows its display text, or the note's name. */
export function labelText(value: string): string {
	const link = /^\[\[([^\]|]*)(?:\|([^\]]*))?\]\]$/.exec(value.trim());
	if (!link) return value.trim();
	return (link[2] ?? link[1].split("/").pop() ?? "").replace(/#.*$/, "").trim();
}

/**
 * The properties that say where a note is, for a landmark dragged to a new place: its
 * new anv-landmark-at, -area or -path, and undefined for the other two, to remove them.
 */
export function placeProperties(shape: LandmarkShape): Record<string, unknown> {
	const all = noteProperties({ shape, label: "", aliases: [], link: "", icon: null, layer: "", id: "", zoom: null, color: "", size: null, status: null, number: "", terrain: "", width: null }, "", "");
	const P = NOTE_PROPERTIES;
	return { [P.at]: all[P.at], [P.area]: all[P.area], [P.path]: all[P.path] };
}
