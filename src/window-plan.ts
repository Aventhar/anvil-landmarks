/**
 * A window onto another note's scene, worked out before it's drawn: which note its
 * `show:` names, the scene as the window shows it (its view applied, its height), and
 * the landmark it focuses on. Plain code, no Obsidian, so it's tested on its own.
 */

import { BlockLandmark, Scene, ViewerAlign, ViewSize } from "./scene/types";
import { LandmarkRef, SceneNoteList } from "./view/landmarks";
import { viewed } from "./scene/view-settings";
import { showView } from "./sidebar/changes";
import { readAlign, readViewSize } from "./scene/values";

/**
 * The note a window's `show:` names, as a link path to resolve: "[[Saltmarsh]]",
 * "[[Maps/Saltmarsh|the town]]", "[[Saltmarsh#Docks]]", or a bare name or path.
 */
export function linkPath(show: string): string {
	let text = show.trim();
	const wiki = /^!?\[\[([^\]]*)\]\]$/.exec(text);
	if (wiki) text = wiki[1];
	text = text.split("|")[0].split("#")[0].trim();
	return text;
}

const same = (a: string, b: string): boolean => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;

/** Whether a landmark goes by a name: its id exactly, or its label or another name, ignoring case and accents. */
function named(landmark: BlockLandmark, name: string): boolean {
	return [landmark.label, ...landmark.aliases].some((n) => n && same(n, name));
}

/**
 * The landmark a window focuses on: by id first, then by label or another name, the
 * scene's own before its notes'. Null when nothing goes by that name.
 */
export function findFocus(scene: Scene, notes: SceneNoteList, focus: string): LandmarkRef | null {
	const name = focus.trim();
	if (!name) return null;
	const byId = scene.landmarks.findIndex((l) => l.id === name);
	if (byId >= 0) return { kind: "block", index: byId };
	const noteById = notes.findIndex((l) => l?.id === name);
	if (noteById >= 0) return { kind: "note", index: noteById };
	const block = scene.landmarks.findIndex((l) => named(l, name));
	if (block >= 0) return { kind: "block", index: block };
	const note = notes.findIndex((l) => l !== null && named(l, name));
	return note >= 0 ? { kind: "note", index: note } : null;
}

/** What a window asks of the scene it shows. */
export interface WindowAsks {
	view: string;
	/** The window's own size, or null for the scene's. */
	viewSize: ViewSize | null;
	/** Where the window sits: its own, not the scene's. */
	align: ViewerAlign;
}

/**
 * The size and place another plugin asks for through the contract, written as in a
 * block: "640 x 320" or "60% x 400", and left, center or right. What can't be read
 * is left to the scene, and said.
 */
export function contractPlace(spec: { viewSize?: string | null; align?: string | null }): {
	viewSize: ViewSize | null;
	align: ViewerAlign;
	problems: string[];
} {
	const problems: string[] = [];
	let viewSize: ViewSize | null = null;
	let align: ViewerAlign = "center";
	if (spec.viewSize) {
		const read = readViewSize(spec.viewSize);
		if ("problem" in read) problems.push(`The window's size "${spec.viewSize}" ${read.problem} It takes the scene's own.`);
		else viewSize = read.value;
	}
	if (spec.align) {
		const read = readAlign(spec.align);
		if ("problem" in read) problems.push(`The window's align "${spec.align}" ${read.problem} It's centered.`);
		else align = read.value;
	}
	return { viewSize, align, problems };
}

/**
 * The scene as a window shows it: a copy, its view applied, its size the window's if
 * it sets one, and placed where the window says. What it can't do, it says.
 */
export function windowScene(scene: Scene, asks: WindowAsks): { scene: Scene; problems: string[] } {
	const copy = JSON.parse(JSON.stringify(scene)) as Scene;
	const problems: string[] = [];
	if (asks.view && !showView(copy, asks.view)) {
		const views = Object.keys(copy.views);
		problems.push(
			`The scene has no view named "${asks.view}"${views.length ? `: it has ${views.join(", ")}` : ""}. It shows as it is.`
		);
	}
	if (asks.viewSize) copy.viewSize = asks.viewSize;
	copy.align = asks.align;
	// With the view's own settings, if it has any.
	return { scene: viewed(copy), problems };
}
