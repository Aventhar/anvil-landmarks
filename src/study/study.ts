/**
 * Study mode: testing yourself on a scene's landmarks. What's asked, whether an answer
 * is right, the choices offered, whether a click is on the place named, and a session
 * from first question to score. Plain code, no Obsidian, so it's tested on its own.
 * See DESIGN.md, "Study mode".
 */

import { BlockLandmark, Point, Scene, StudyMode } from "../scene/types";
import { LandmarkRef, SceneNoteList, onHiddenLayer, sameRef } from "../view/landmarks";
import { insidePolygon } from "../view/shapes";

export type { StudyMode };

export const STUDY_MODES: Array<{ mode: StudyMode; name: string; icon: string; hint: string }> = [
	{ mode: "reveal", name: "Reveal", icon: "eye", hint: "Everything is covered. Click a cover or a pin to check yourself." },
	{ mode: "where", name: "Where is it?", icon: "crosshair", hint: "A name is given: click its place on the scene." },
	{ mode: "what", name: "What is it?", icon: "help-circle", hint: "A place is lit up: type its name, or pick it from four." },
];

/** What a session covers: everything shown, one layer's landmarks, or a view's. */
export type StudyScope = { kind: "all" } | { kind: "layer"; name: string } | { kind: "view"; name: string };

/** One landmark to be asked about: its answer, and the other names that count. */
export interface StudyItem {
	ref: LandmarkRef;
	landmark: BlockLandmark;
	answer: string;
	names: string[];
}

/** The scopes a scene offers: everything, each of its views, each layer with landmarks. */
export function studyScopes(scene: Scene, notes: SceneNoteList): Array<{ scope: StudyScope; name: string }> {
	const scopes: Array<{ scope: StudyScope; name: string }> = [{ scope: { kind: "all" }, name: "Everything shown" }];
	for (const name of Object.keys(scene.views)) scopes.push({ scope: { kind: "view", name }, name: `View: ${name}` });
	const all: BlockLandmark[] = [...scene.landmarks];
	for (const note of notes) if (note) all.push(note);
	for (const layer of scene.layers) {
		if (all.some((l) => l.layer === layer.name)) scopes.push({ scope: { kind: "layer", name: layer.name }, name: `Layer: ${layer.name}` });
	}
	return scopes;
}

/**
 * The landmarks a session asks about: those shown, in the scope, with a name to
 * answer. A view covers what's on its layers and on the picture itself.
 */
export function studyItems(scene: Scene, notes: SceneNoteList, scope: StudyScope): StudyItem[] {
	const inScope = (landmark: BlockLandmark): boolean => {
		if (scope.kind === "layer") return landmark.layer === scope.name;
		if (scope.kind === "view") return landmark.layer === "" || (scene.views[scope.name] ?? []).includes(landmark.layer);
		return true;
	};
	const items: StudyItem[] = [];
	const add = (ref: LandmarkRef, landmark: BlockLandmark | null): void => {
		if (!landmark || onHiddenLayer(scene, landmark) || !inScope(landmark)) return;
		const answer = landmark.label.trim();
		if (!answer) return;
		items.push({ ref, landmark, answer, names: [answer, ...landmark.aliases] });
	};
	scene.landmarks.forEach((landmark, index) => add({ kind: "block", index }, landmark));
	notes.forEach((landmark, index) => add({ kind: "note", index }, landmark));
	return items;
}

/** An answer as it's compared: no case, accents, punctuation or extra spaces. */
export function normalAnswer(text: string): string {
	return text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}

/** Whether what was typed is the landmark's name, or one of its other names. */
export function isRight(item: StudyItem, typed: string): boolean {
	const given = normalAnswer(typed);
	return given !== "" && item.names.some((n) => normalAnswer(n) === given);
}

/** A shuffled copy, with the random source given so tests can fix it. */
export function shuffled<T>(list: readonly T[], random: () => number = Math.random): T[] {
	const copy = [...list];
	for (let i = copy.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		[copy[i], copy[j]] = [copy[j], copy[i]];
	}
	return copy;
}

/** Up to four answers to pick from: the right one and others from the scene, in any order. */
export function choicesFor(item: StudyItem, items: StudyItem[], random: () => number = Math.random): string[] {
	const others: string[] = [];
	for (const other of shuffled(items, random)) {
		const name = other.answer;
		if (normalAnswer(name) === normalAnswer(item.answer) || others.some((o) => normalAnswer(o) === normalAnswer(name))) continue;
		others.push(name);
		if (others.length === 3) break;
	}
	return shuffled([item.answer, ...others], random);
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const length = dx * dx + dy * dy;
	const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
	return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Whether a click at `at` (picture pixels) is on a landmark: inside an area, or within
 * `near` picture pixels of a point or a path.
 */
export function hits(landmark: BlockLandmark, at: Point, near: number): boolean {
	const { shape } = landmark;
	if (shape.kind === "point") return Math.hypot(at.x - shape.at.x, at.y - shape.at.y) <= near;
	if (shape.kind === "area" && insidePolygon(at, shape.points)) return true;
	const points = shape.points;
	const closed = shape.kind === "area" ? [...points, points[0]] : points;
	for (let i = 1; i < closed.length; i++) if (distanceToSegment(at, closed[i - 1], closed[i]) <= near) return true;
	return false;
}

/** How a question went: right first time, or not. */
export interface StudyResult {
	item: StudyItem;
	right: boolean;
}

/**
 * A session: the items in a shuffled order, asked one at a time. Each is answered
 * once; a wrong answer counts as missed, and the right one is shown before moving on.
 */
export class StudySession {
	readonly order: StudyItem[];
	readonly results: StudyResult[] = [];

	constructor(
		readonly mode: StudyMode,
		items: StudyItem[],
		/** Every item in scope, for the choices: a second round on the missed still offers the others. */
		readonly all: StudyItem[] = items,
		random: () => number = Math.random
	) {
		this.order = shuffled(items, random);
	}

	/** The item being asked, or null when the session is over. */
	get current(): StudyItem | null {
		return this.order[this.results.length] ?? null;
	}

	get done(): boolean {
		return this.results.length >= this.order.length;
	}

	get score(): number {
		return this.results.filter((r) => r.right).length;
	}

	/** Records the current item's answer, and moves on. */
	answer(right: boolean): void {
		const item = this.current;
		if (item) this.results.push({ item, right });
	}

	/** Reveal mode answers in any order: records one item, wherever it is, if not yet. */
	answerItem(ref: LandmarkRef, right: boolean): void {
		if (this.results.some((r) => sameRef(r.item.ref, ref))) return;
		const at = this.order.findIndex((i) => sameRef(i.ref, ref));
		if (at < 0) return;
		// Keeps `current` pointing at the first not yet answered.
		const [item] = this.order.splice(at, 1);
		this.order.splice(this.results.length, 0, item);
		this.results.push({ item, right });
	}

	/** Whether an item has been answered yet. */
	answered(ref: LandmarkRef): boolean {
		return this.results.some((r) => sameRef(r.item.ref, ref));
	}

	missed(): StudyItem[] {
		return this.results.filter((r) => !r.right).map((r) => r.item);
	}

	/** A summary line: "8 of 10 right". */
	summary(): string {
		return `${this.score} of ${this.order.length} right`;
	}
}
