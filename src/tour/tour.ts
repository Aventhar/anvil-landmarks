/**
 * Tours: landmarks visited in order, with Next and Back. A stop names its landmark as
 * a window's focus does (id, then label or another name, the scene's own before its
 * notes'), so it's worked out as the tour is taken: note landmarks come and go.
 * Plain code, no Obsidian, so it's tested on its own.
 */

import { BlockLandmark, Scene, Tour, TourStop } from "../scene/types";
import { LandmarkRef, SceneNoteList, landmarkAt } from "../view/landmarks";
import { findFocus } from "../window-plan";

/** A stop as it's shown: the landmark found, its name, the words, the zoom to show it at. */
export interface TourPlace {
	ref: LandmarkRef;
	title: string;
	text: string;
	/** 1 is 100%, or null to keep the zoom as it is. */
	zoom: number | null;
	/** A note landmark's note, by path, or "". */
	note: string;
}

/** "[[Tomatoes|the tomatoes]]" → "Tomatoes": a stop may be written as a link to its note. */
export function stopTarget(written: string): string {
	const link = /^\s*\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]\s*$/.exec(written);
	return (link ? link[1] : written).trim();
}

/** A tour by name, case aside, or null. */
export function tourNamed(scene: Scene, name: string): Tour | null {
	const wanted = name.trim().toLowerCase();
	return scene.tours.find((t) => t.name.toLowerCase() === wanted) ?? null;
}

/** The stops of a tour that can be shown, and the names of those that can't be found. */
export function takeTour(tour: Tour, scene: Scene, notes: SceneNoteList): { places: TourPlace[]; missing: string[] } {
	const places: TourPlace[] = [];
	const missing: string[] = [];
	for (const stop of tour.stops) {
		const ref = findFocus(scene, notes, stopTarget(stop.landmark));
		const landmark = ref ? landmarkAt(scene, notes, ref) : null;
		if (!ref || !landmark) {
			missing.push(stop.landmark);
			continue;
		}
		const note = ref.kind === "note" ? (notes[ref.index]?.note ?? "") : "";
		places.push({ ref, title: landmark.label || stopTarget(stop.landmark), text: stop.text, zoom: stop.zoom ?? tour.zoom, note });
	}
	return { places, missing };
}

/** "Stops 3 and 5 aren't on the scene": what a tour couldn't find, said once. */
export function missingText(missing: string[]): string {
	if (!missing.length) return "";
	const names = missing.map((m) => `"${m}"`);
	const listed = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
	return `${listed} ${missing.length === 1 ? "isn't a landmark" : "aren't landmarks"} on this scene, so the tour goes past ${missing.length === 1 ? "it" : "them"}.`;
}

// --------------------------------------------------------------------- editing --

/**
 * What a stop calls a landmark: its id when it has one (which outlasts a new label),
 * else its label; a note landmark without either, its note's name.
 */
export function stopName(landmark: BlockLandmark, note = ""): string {
	if (landmark.id) return landmark.id;
	if (landmark.label) return landmark.label;
	return note.replace(/^.*\//, "").replace(/\.md$/i, "");
}

/** A name no other tour has: "Tour", "Tour 2"… */
export function freeTourName(scene: Scene, base = "Tour"): string {
	const taken = new Set(scene.tours.map((t) => t.name.toLowerCase()));
	let name = base;
	for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
	return name;
}

/** Renames a tour; false when the name is empty or another tour has it. */
export function renameTour(scene: Scene, tour: Tour, name: string): boolean {
	const next = name.trim();
	if (!next || scene.tours.some((t) => t !== tour && t.name.toLowerCase() === next.toLowerCase())) return false;
	tour.name = next;
	return true;
}

/** Moves a stop up (-1) or down (1); false when it's already at that end. */
export function moveStop(tour: Tour, index: number, by: -1 | 1): boolean {
	const to = index + by;
	if (index < 0 || to < 0 || to >= tour.stops.length) return false;
	const [stop] = tour.stops.splice(index, 1);
	tour.stops.splice(to, 0, stop);
	return true;
}

/** A new stop at a landmark. */
export const newStop = (landmark: string): TourStop => ({ landmark, text: "", zoom: null });
