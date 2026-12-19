/**
 * Note landmarks: notes that place themselves on a scene through their properties.
 * See DESIGN.md, "Landmarks: in the block, or notes". Reading those properties, and
 * the properties to write for a landmark. Plain code, no Obsidian.
 *
 * ```yaml
 * landmark-on: "[[Saltmarsh]]"
 * landmark-at: [1240, 860]
 * landmark-icon: lucide:anchor
 * ```
 *
 * A note names the note its scene is in; the first scene in that note is the one it's
 * on. Its label is the note's name unless `landmark-label` says otherwise, and its
 * other names are the note's own `aliases`.
 */

import { BlockLandmark, LandmarkShape, Point, ReviewStatus, ZoomRange } from "./types";
import { currentColor } from "../palette-colors";
import { isColor, readIcon, readPinSize, readPoint, readPoints, readStatus, readZoomRange } from "./values";
import { LABEL_LOOK_KEYS, labelLookEntries, readLabelLook } from "../look";
import type { LabelLook, PinSize } from "../look";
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

/** The property names. Fixed, not settings, so every vault's notes work the same way. */
export const NOTE_PROPERTIES = {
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

/** Every landmark- property: what taking a note off its scene removes. */
export const ALL_NOTE_PROPERTIES: string[] = Object.values(NOTE_PROPERTIES);

/** A landmark that's a note: the same as a block landmark, with the note it is. */
export interface NoteLandmark extends BlockLandmark {
	/** The note's path. */
	note: string;
}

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
 * with `landmark-on`: which scene that names is the caller's to work out.
 */
export function readNoteLandmark(frontmatter: Record<string, unknown>, note: { path: string; basename: string }): NoteRead {
	const P = NOTE_PROPERTIES;
	const places = ([P.at, P.area, P.path] as const).filter((key) => frontmatter[key] !== undefined && frontmatter[key] !== null && frontmatter[key] !== "");
	if (places.length === 0) return { problem: `has no place on the scene: give it ${P.at} (a point), ${P.area} or ${P.path}.` };
	if (places.length > 1) return { problem: `has more than one place (${places.join(", ")}). Give it one.` };

	const key = places[0];
	let shape: LandmarkShape;
	if (key === P.at) {
		const at = readPoint(frontmatter[key]);
		if ("problem" in at) return { problem: `${key} ${at.problem}` };
		shape = { kind: "point", at: at.value };
	} else {
		const points = readPoints(frontmatter[key], key === P.area ? 3 : 2);
		if ("problem" in points) return { problem: `${key} ${points.problem}` };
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
			status: statusOf(frontmatter[P.status]),
			number: text(frontmatter[P.number]),
			terrain: shape.kind === "point" ? "" : text(frontmatter[P.terrain]),
			width: shape.kind === "path" ? widthOf(frontmatter[P.width]) : null,
			// A label setting that can't be read is left out, as a bad color is.
			...labelLookOf(frontmatter),
			note: note.path,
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

/** A note landmark's own label settings, from its landmark-label- properties: none when it has none. */
function labelLookOf(frontmatter: Record<string, unknown>): { labelLook?: LabelLook } {
	const look = readLabelLook(frontmatter, "landmark-", () => undefined);
	return look ? { labelLook: look } : {};
}

/** The landmark-label- properties for a landmark's label settings, undefined for each it doesn't set. */
function labelProperties(look: LabelLook | null | undefined): Record<string, unknown> {
	const props: Record<string, unknown> = {};
	for (const key of Object.keys(LABEL_LOOK_KEYS)) props[`landmark-${key}`] = undefined;
	for (const [key, value] of labelLookEntries(look)) props[`landmark-${key}`] = value;
	return props;
}
