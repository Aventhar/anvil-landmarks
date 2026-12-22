/**
 * Note landmarks: notes that place themselves on a scene through their properties.
 * See DESIGN.md, "Landmarks: in the block, or notes". Reading those properties, and
 * the properties to write for a landmark. Plain code, no Obsidian.
 *
 * ```yaml
 * anv-landmark-on: "[[Saltmarsh]]"
 * anv-landmark-at: [1240, 860]
 * anv-landmark-icon: lucide:anchor
 * ```
 *
 * A note names the note its scene is in; the first scene in that note is the one it's
 * on, or the one whose `id` follows a #: `[[Saltmarsh#harbor]]`. Its label is the
 * note's name unless `anv-landmark-label` says otherwise, and its other names are the
 * note's own `aliases`.
 *
 * A note on several scenes (a town on two maps) lists them, and its places in the same
 * order, one per scene:
 *
 * ```yaml
 * anv-landmark-on: ["[[Saltmarsh]]", "[[Coast#north]]"]
 * anv-landmark-at: ["1240, 860", "310, 95"]
 * ```
 *
 * Its other landmark- properties are the same on every scene.
 */

import { SUITE_PREFIX } from "../kit/properties";
import { BlockLandmark, LandmarkShape, Point, ReviewStatus, ZoomRange } from "./types";
import { currentColor } from "../palette-colors";
import { isColor, readIcon, readPinShape, readPinSize, readPoint, readPoints, readStatus, readZoomRange } from "./values";
import { LABEL_LOOK_KEYS, labelLookEntries, readLabelLook } from "../look";
import type { LabelLook, PinShape, PinSize } from "../look";
import { iconText, num, zoomRangeText } from "./write";

/** A note's zoom range, or null when it has none or it can't be read: the note still shows. */
function zoomOf(value: unknown): ZoomRange | null {
	if (value === undefined || value === null || value === "") return null;
	const read = readZoomRange(value);
	return "value" in read ? read.value : null;
}

/** A note's review status, or null when it has none or it can't be read: the note still shows. */
function statusOf(value: unknown): ReviewStatus | null {
	if (value === undefined || value === null || value === "") return null;
	const read = readStatus(value);
	return "value" in read ? read.value : null;
}

/** A road's width, or null when it has none or it isn't a number above 0. */
function widthOf(value: unknown): number | null {
	const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
	return Number.isFinite(n) && n > 0 ? n : null;
}

/** The prefix the suite starts every property it owns with (anvil-kit). Each plugin's settings can change it. */
export { SUITE_PREFIX };

/** Each property's name after the prefix. */
export const NOTE_PROPERTY_ENDS = {
	on: "landmark-on",
	at: "landmark-at",
	area: "landmark-area",
	path: "landmark-path",
	icon: "landmark-icon",
	layer: "landmark-layer",
	label: "landmark-label",
	zoom: "landmark-zoom",
	color: "landmark-color",
	size: "landmark-size",
	pinShape: "landmark-pin-shape",
	pinBackground: "landmark-pin-background",
	iconColor: "landmark-icon-color",
	labelShown: "landmark-label-shown",
	labelPosition: "landmark-label-position",
	labelColor: "landmark-label-color",
	labelBackground: "landmark-label-background",
	labelFont: "landmark-label-font",
	labelSize: "landmark-label-size",
	status: "landmark-status",
	number: "landmark-number",
	terrain: "landmark-terrain",
	width: "landmark-width",
} as const;

/** The property names a new vault starts with: the suite's prefix, then the name. Scene packages use these. */
export const DEFAULT_NOTE_PROPERTIES = Object.fromEntries(Object.entries(NOTE_PROPERTY_ENDS).map(([key, end]) => [key, SUITE_PREFIX + end])) as Record<
	keyof typeof NOTE_PROPERTY_ENDS,
	string
>;

export type NotePropertyKey = keyof typeof NOTE_PROPERTY_ENDS;

export const NOTE_PROPERTY_KEYS = Object.keys(NOTE_PROPERTY_ENDS) as NotePropertyKey[];

/** A property's name: its own, when settings give it one, else the prefix and its name. */
export function notePropertyName(key: NotePropertyKey, prefix: string, names: Partial<Record<NotePropertyKey, string>> = {}): string {
	return names[key]?.trim() || prefix + NOTE_PROPERTY_ENDS[key];
}

/**
 * The property names in use: the defaults, or what settings name them (setNoteProperties).
 * Changed in place, so every module reading it follows.
 */
export const NOTE_PROPERTIES: Record<NotePropertyKey, string> = { ...DEFAULT_NOTE_PROPERTIES };

/** Every landmark property in use: what taking a note off its scene removes. */
export const ALL_NOTE_PROPERTIES: string[] = Object.values(NOTE_PROPERTIES);

/**
 * Names a note may still use, each to the name now in use: those from before 1.5.0,
 * without the anv- prefix ("landmark-at"), and any a property had before it was
 * renamed in settings. They're read as the names in use, and a note's are renamed
 * whenever Anvil-Landmarks writes to it, or all at once with the Rename old landmark
 * properties command.
 */
export const OLD_NOTE_PROPERTIES: Record<string, string> = {};

/** The old names where a base names them: in filters, formulas and columns. Longest first, so none stops short. */
let oldInBase: RegExp | null = null;

/**
 * Sets the names in use, and the names properties had before they were renamed:
 * each property's own name, or the prefix and its name.
 */
export function setNoteProperties(
	names: Partial<Record<NotePropertyKey, string>> = {},
	former: Partial<Record<NotePropertyKey, string[]>> = {},
	prefix = SUITE_PREFIX
): void {
	for (const key of NOTE_PROPERTY_KEYS) NOTE_PROPERTIES[key] = notePropertyName(key, prefix, names);
	ALL_NOTE_PROPERTIES.splice(0, ALL_NOTE_PROPERTIES.length, ...Object.values(NOTE_PROPERTIES));
	for (const old of Object.keys(OLD_NOTE_PROPERTIES)) delete OLD_NOTE_PROPERTIES[old];
	const inUse = new Set(ALL_NOTE_PROPERTIES);
	for (const key of NOTE_PROPERTY_KEYS) {
		const olds = [NOTE_PROPERTY_ENDS[key], DEFAULT_NOTE_PROPERTIES[key], ...(former[key] ?? [])];
		// A name now in use by any property is that property's, not an old one.
		for (const old of olds) if (old && !inUse.has(old)) OLD_NOTE_PROPERTIES[old] = NOTE_PROPERTIES[key];
	}
	const escape = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const olds = Object.keys(OLD_NOTE_PROPERTIES).sort((a, b) => b.length - a.length);
	oldInBase = olds.length ? new RegExp(`(?<![\\w-])(${olds.map(escape).join("|")})(?![\\w-])`, "g") : null;
}

setNoteProperties();

/** Whether a note's properties use any of the old names. */
export function hasOldProperties(frontmatter: Record<string, unknown> | undefined): boolean {
	return !!frontmatter && Object.keys(frontmatter).some((key) => key in OLD_NOTE_PROPERTIES);
}

/** A note's properties read with each old name as its new one. Where a note has both, the new one wins. */
export function currentProperties(frontmatter: Record<string, unknown>): Record<string, unknown> {
	if (!hasOldProperties(frontmatter)) return frontmatter;
	const current: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(frontmatter)) {
		const now = OLD_NOTE_PROPERTIES[key];
		if (!now) current[key] = value;
		else if (!(now in frontmatter) && !(now in current)) current[now] = value;
	}
	return current;
}

/** The name a note gives a property under: the one in use, or an old one; null when it has neither. */
export function nameInNote(frontmatter: Record<string, unknown> | undefined, key: NotePropertyKey): string | null {
	if (!frontmatter) return null;
	const now = NOTE_PROPERTIES[key];
	if (frontmatter[now] !== undefined) return now;
	return Object.keys(frontmatter).find((name) => OLD_NOTE_PROPERTIES[name] === now) ?? null;
}

/** Every name a note may give a property under: the one in use, then its old ones. */
export function namesOf(key: NotePropertyKey): string[] {
	const now = NOTE_PROPERTIES[key];
	return [now, ...Object.keys(OLD_NOTE_PROPERTIES).filter((old) => OLD_NOTE_PROPERTIES[old] === now)];
}

/**
 * A note's text with its landmark properties under the default names, for a scene
 * package: whoever opens it reads those, whatever they've renamed theirs to.
 */
export function withDefaultNames(text: string): string {
	const top = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
	if (!top) return text;
	const toDefault = new Map<string, string>();
	for (const key of NOTE_PROPERTY_KEYS) for (const name of namesOf(key)) toDefault.set(name, DEFAULT_NOTE_PROPERTIES[key]);
	const lines = top[1].split(/\r?\n/).map((line) => {
		const named = /^(["']?)([^"':\s][^"':]*?)\1(\s*:)/.exec(line);
		const to = named ? toDefault.get(named[2]) : undefined;
		return named && to ? `${to}${named[3]}${line.slice(named[0].length)}` : line;
	});
	const start = top[0].indexOf(top[1]);
	return text.slice(0, start) + lines.join("\n") + text.slice(start + top[1].length);
}

/** A base file's text with the old property names made the ones in use, or null when it has none. */
export function renameOldInBase(text: string): string | null {
	if (!oldInBase) return null;
	const renamed = text.replace(oldInBase, (old: string) => OLD_NOTE_PROPERTIES[old] ?? old);
	return renamed === text ? null : renamed;
}

/**
 * Renames a note's old properties to the new names, in place and in the same order.
 * Where a note has both, the new one is kept. Returns whether anything changed.
 */
export function renameOldProperties(frontmatter: Record<string, unknown>): boolean {
	if (!hasOldProperties(frontmatter)) return false;
	const current = currentProperties(frontmatter);
	for (const key of Object.keys(frontmatter)) delete frontmatter[key];
	Object.assign(frontmatter, current);
	return true;
}

/** A landmark that's a note: the same as a block landmark, with the note it is. */
export interface NoteLandmark extends BlockLandmark {
	/** The note's path. */
	note: string;
	/** Which of the scenes listed in anv-landmark-on this is, from 0; -1 or left out when it names one scene. */
	place?: number;
}

/** Whether a value is a list of places, one per scene, rather than one point written as two numbers. */
function isPlaceList(value: unknown): value is unknown[] {
	return Array.isArray(value) && !(value.length === 2 && value.every((v) => typeof v === "number"));
}

/** A place property's value for one scene: the whole value for one scene, or its entry in the list. */
function placeValue(value: unknown, place: number): unknown {
	if (place < 0) return value;
	return isPlaceList(value) ? value[place] : undefined;
}

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const ordinal = (n: number): string => ORDINALS[n] ?? `${n + 1}th`;

export type NoteRead = { landmark: NoteLandmark } | { problem: string };

const text = (value: unknown): string =>
	typeof value === "string" ? value.trim() : typeof value === "number" && Number.isFinite(value) ? String(value) : "";

/** The note's other names: its aliases property, as a list or one name. */
function aliasesOf(frontmatter: Record<string, unknown>): string[] {
	const value = frontmatter.aliases ?? frontmatter.alias;
	const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
	return list.map(text).filter(Boolean);
}

/**
 * The landmark a note's properties describe, or why it can't be placed. Only for a note
 * with `anv-landmark-on`: which scene that names is the caller's to work out.
 */
export function readNoteLandmark(given: Record<string, unknown>, note: { path: string; basename: string }, place = -1): NoteRead {
	const P = NOTE_PROPERTIES;
	const frontmatter = currentProperties(given);
	const has = (value: unknown): boolean => value !== undefined && value !== null && value !== "";
	const places = ([P.at, P.area, P.path] as const).filter((key) => has(placeValue(frontmatter[key], place)));
	if (places.length === 0) {
		if (place >= 0) {
			return {
				problem: `has no place on its ${ordinal(place)} scene in ${P.on}: give ${P.at} (or ${P.area}, ${P.path}) one entry per scene, in the same order.`,
			};
		}
		return { problem: `has no place on the scene: give it ${P.at} (a point), ${P.area} or ${P.path}.` };
	}
	if (places.length > 1) return { problem: `has more than one place (${places.join(", ")}). Give it one.` };

	const key = places[0];
	const value = placeValue(frontmatter[key], place);
	const where = place >= 0 ? `${key}, its ${ordinal(place)} entry,` : key;
	let shape: LandmarkShape;
	if (key === P.at) {
		const at = readPoint(value);
		if ("problem" in at) return { problem: `${where} ${at.problem}` };
		shape = { kind: "point", at: at.value };
	} else {
		const points = readPoints(value, key === P.area ? 3 : 2);
		if ("problem" in points) return { problem: `${where} ${points.problem}` };
		shape = { kind: key === P.area ? "area" : "path", points: points.value };
	}

	let icon: BlockLandmark["icon"] = null;
	const iconValue = text(frontmatter[P.icon]);
	if (iconValue) {
		const read = readIcon(iconValue);
		// A bad icon doesn't lose the landmark: it's drawn with the default one.
		if ("value" in read) icon = read.value;
	}

	return {
		landmark: {
			shape,
			label: text(frontmatter[P.label]) || note.basename,
			aliases: aliasesOf(frontmatter),
			link: note.path,
			icon,
			layer: text(frontmatter[P.layer]),
			id: "",
			zoom: zoomOf(frontmatter[P.zoom]),
			color: colorProperty(frontmatter[P.color]),
			size: sizeOf(frontmatter[P.size]),
			...pinShapeOf(frontmatter[P.pinShape]),
			...(colorProperty(frontmatter[P.pinBackground]) ? { pinBackground: colorProperty(frontmatter[P.pinBackground]) } : {}),
			...(colorProperty(frontmatter[P.iconColor]) ? { iconColor: colorProperty(frontmatter[P.iconColor]) } : {}),
			status: statusOf(frontmatter[P.status]),
			number: text(frontmatter[P.number]),
			terrain: shape.kind === "point" ? "" : text(frontmatter[P.terrain]),
			width: shape.kind === "path" ? widthOf(frontmatter[P.width]) : null,
			// A label setting that can't be read is left out, as a bad color is.
			...labelLookOf(frontmatter),
			note: note.path,
			...(place >= 0 ? { place } : {}),
		},
	};
}

/** "300,200 900,200 900,640": points as the properties write them, as text. */
export function pointsText(points: Point[]): string {
	return points.map((p) => `${num(p.x)},${num(p.y)}`).join(" ");
}

/**
 * The landmark- properties a note should have for this landmark, by name, with
 * undefined for each one it shouldn't have. `onScene` is the link to the scene's note.
 */
export function noteProperties(landmark: BlockLandmark, onScene: string, basename: string): Record<string, unknown> {
	const P = NOTE_PROPERTIES;
	const { shape } = landmark;
	return {
		[P.on]: onScene,
		[P.at]: shape.kind === "point" ? [shape.at.x, shape.at.y] : undefined,
		[P.area]: shape.kind === "area" ? pointsText(shape.points) : undefined,
		[P.path]: shape.kind === "path" ? pointsText(shape.points) : undefined,
		[P.icon]: landmark.icon ? iconText(landmark.icon) : undefined,
		[P.layer]: landmark.layer || undefined,
		[P.label]: landmark.label && landmark.label !== basename ? landmark.label : undefined,
		[P.zoom]: landmark.zoom ? zoomRangeText(landmark.zoom) : undefined,
		[P.color]: landmark.color ? currentColor(landmark.color) : undefined,
		[P.size]: landmark.size ?? undefined,
		[P.pinShape]: landmark.pinShape ?? undefined,
		[P.pinBackground]: landmark.pinBackground ? currentColor(landmark.pinBackground) : undefined,
		[P.iconColor]: landmark.iconColor ? currentColor(landmark.iconColor) : undefined,
		...labelProperties(landmark.labelLook),
		[P.status]: landmark.status ?? undefined,
		[P.number]: landmark.number || undefined,
		[P.terrain]: shape.kind !== "point" && landmark.terrain ? landmark.terrain : undefined,
		[P.width]: shape.kind === "path" && landmark.width ? landmark.width : undefined,
	};
}

/**
 * A note name for a landmark's label: the characters a file name can't have made
 * dashes, trimmed. "Landmark" for a label with nothing left.
 */
export function noteNameFor(label: string): string {
	const name = label
		.replace(/[\\/:*?"<>|#^[\]]/g, "-")
		.replace(/\s+/g, " ")
		.replace(/^[.\s-]+|[\s.-]+$/g, "")
		.trim();
	return name || "Landmark";
}

/** A note landmark's own pin shape, kept off it when it has none or it isn't one. */
function pinShapeOf(value: unknown): { pinShape?: PinShape } {
	const shape = readPinShape(value);
	return shape ? { pinShape: shape } : {};
}

/** A note landmark's pin size, or null when it has none or it isn't one. */
function sizeOf(value: unknown): PinSize | null {
	const read = readPinSize(value);
	return "value" in read ? read.value : null;
}

/** A note landmark's color, or "" when it has none or it isn't one. */
function colorProperty(value: unknown): string {
	const color = text(value);
	return isColor(color) ? color : "";
}

/** Each label setting's key in the look (LABEL_LOOK_KEYS), as the note property that holds it. */
const LABEL_PROPERTY_OF: Record<string, NotePropertyKey> = {
	"label-shown": "labelShown",
	"label-position": "labelPosition",
	"label-color": "labelColor",
	"label-background": "labelBackground",
	"label-font": "labelFont",
	"label-size": "labelSize",
};

/** A note landmark's own label settings, from its label properties: none when it has none. */
function labelLookOf(frontmatter: Record<string, unknown>): { labelLook?: LabelLook } {
	const record: Record<string, unknown> = {};
	for (const [key, property] of Object.entries(LABEL_PROPERTY_OF)) record[key] = frontmatter[NOTE_PROPERTIES[property]];
	const look = readLabelLook(record, "", () => undefined);
	return look ? { labelLook: look } : {};
}

/** The anv-landmark-label- properties for a landmark's label settings, undefined for each it doesn't set. */
function labelProperties(look: LabelLook | null | undefined): Record<string, unknown> {
	const props: Record<string, unknown> = {};
	for (const key of Object.keys(LABEL_LOOK_KEYS)) props[NOTE_PROPERTIES[LABEL_PROPERTY_OF[key]]] = undefined;
	for (const [key, value] of labelLookEntries(look)) props[NOTE_PROPERTIES[LABEL_PROPERTY_OF[key]]] = value;
	return props;
}

/** "1240, 860": a point as one entry of a anv-landmark-at list. */
const pointEntry = (shape: LandmarkShape): string => (shape.kind === "point" ? `${num(shape.at.x)}, ${num(shape.at.y)}` : pointsText(shape.points));

/**
 * Writes a landmark's place into a note's properties: the whole anv-landmark-at (or -area,
 * -path) for a note on one scene, or its entry in the list for one of several. The
 * other place properties are removed for one scene, and their entry emptied for one
 * of several.
 */
export function writePlace(frontmatter: Record<string, unknown>, shape: LandmarkShape, place: number): void {
	const P = NOTE_PROPERTIES;
	const keys = [P.at, P.area, P.path] as const;
	const own = shape.kind === "point" ? P.at : shape.kind === "area" ? P.area : P.path;
	if (place < 0) {
		const single = noteProperties({ shape, label: "", aliases: [], link: "", icon: null, layer: "", id: "", zoom: null, color: "", size: null, status: null, number: "", terrain: "", width: null }, "", "");
		for (const key of keys) {
			if (single[key] === undefined) delete frontmatter[key];
			else frontmatter[key] = single[key];
		}
		return;
	}
	const scenes = Array.isArray(frontmatter[P.on]) ? (frontmatter[P.on] as unknown[]).length : place + 1;
	for (const key of keys) {
		const current = frontmatter[key];
		const list: unknown[] = isPlaceList(current) ? [...current] : [];
		if (key !== own && list.length === 0) continue;
		while (list.length < Math.max(scenes, place + 1)) list.push("");
		list[place] = key === own ? pointEntry(shape) : "";
		if (list.every((entry) => entry === "" || entry === null || entry === undefined)) delete frontmatter[key];
		else frontmatter[key] = list;
	}
}

/**
 * Takes a note off one of its scenes. On one scene (or the last of several), every
 * landmark- property goes; on several, that scene's entry goes from anv-landmark-on and
 * from the place lists, and a note left on one scene is written as one again.
 */
export function removePlace(frontmatter: Record<string, unknown>, place: number): void {
	const P = NOTE_PROPERTIES;
	const scenes = frontmatter[P.on];
	if (place < 0 || !Array.isArray(scenes) || scenes.length <= 1) {
		for (const key of ALL_NOTE_PROPERTIES) delete frontmatter[key];
		return;
	}
	const left = scenes.filter((_, i) => i !== place);
	for (const key of [P.at, P.area, P.path] as const) {
		const current = frontmatter[key];
		if (!isPlaceList(current)) continue;
		const kept = current.filter((_, i) => i !== place);
		if (kept.every((entry) => entry === "" || entry === null || entry === undefined)) delete frontmatter[key];
		else frontmatter[key] = kept;
	}
	// One scene left: written as a note on one scene writes it.
	if (left.length === 1) keepOnlyPlace(frontmatter, 0);
	frontmatter[P.on] = left.length === 1 ? left[0] : left;
}

/**
 * A note on several scenes, made a note on one of them: each place list cut to its
 * entry for `place`, written as a note on one scene writes it. anv-landmark-on is the
 * caller's to set.
 */
export function keepOnlyPlace(frontmatter: Record<string, unknown>, place: number): void {
	for (const key of [NOTE_PROPERTIES.at, NOTE_PROPERTIES.area, NOTE_PROPERTIES.path] as const) {
		const current = frontmatter[key];
		if (!isPlaceList(current)) continue;
		const entry = current[place];
		if (entry === "" || entry === null || entry === undefined) delete frontmatter[key];
		else if (key === NOTE_PROPERTIES.at) {
			const point = readPoint(entry);
			frontmatter[key] = "value" in point ? [point.value.x, point.value.y] : entry;
		} else frontmatter[key] = entry;
	}
}
