/**
 * A scene as an Obsidian Canvas (JSON Canvas 1.0). Canvas positions are pixels, as a
 * scene's are, so everything lands where it is on the picture: the picture at its
 * full size, the layers shown over it, an area as a group round
 * its outline, and each landmark as a card at its place (a note landmark's note, or
 * a text card with its name, link and review status). Tours can come as arrows from
 * stop to stop. Plain code, no Obsidian, so it's tested on its own; the files' paths
 * and sizes are worked out by the caller.
 *
 * Canvas draws every group under every other node, the largest lowest, and arrows
 * under nodes. A picture as a file node would hide the areas and the tours, so the
 * picture and its layers are groups with the image as their background instead.
 */

import { BlockLandmark, Layer, Point, Scene, Size } from "../scene/types";
import { NoteLandmark } from "../scene/note-landmark";
import { refKey, shownLandmarks } from "../view/landmarks";
import { anchorOf, bounds } from "../view/shapes";
import { landmarkName } from "../editor/draft";
import { STATUS_NAMES } from "../review";
import { takeTour } from "../tour/tour";

export type CanvasColor = string;

export type CanvasSide = "top" | "right" | "bottom" | "left";

interface NodeBase {
	id: string;
	x: number;
	y: number;
	width: number;
	height: number;
	color?: CanvasColor;
}

export type CanvasNode =
	| (NodeBase & { type: "file"; file: string })
	| (NodeBase & { type: "text"; text: string })
	| (NodeBase & { type: "group"; label?: string; background?: string; backgroundStyle?: "cover" | "ratio" | "repeat" });

export interface CanvasEdge {
	id: string;
	fromNode: string;
	fromSide: CanvasSide;
	toNode: string;
	toSide: CanvasSide;
	toEnd: "arrow";
	color?: CanvasColor;
	label?: string;
}

export interface CanvasData {
	nodes: CanvasNode[];
	edges: CanvasEdge[];
}

/** A layer as a picture to put on the canvas, found in the vault and measured. */
export interface CanvasLayer {
	layer: Layer;
	/** The file's path in the vault. */
	path: string;
	at: Point;
	size: Size;
}

export interface CanvasInput {
	/** The scene's name, on the picture's group. */
	name: string;
	scene: Scene;
	/** The scene's note landmarks. */
	notes: NoteLandmark[];
	/** The picture's path in the vault, and its size. */
	picture: { path: string; size: Size };
	/** The image, frame and drawing layers shown, in order, lowest first. */
	layers: CanvasLayer[];
	/** The color areas take without one of their own: the scene's look, else the vault's; "" for none. */
	areaColor?: string;
	/** A terrain's color, by its name, or "". */
	terrainColor?: (terrain: string) => string;
}

export interface CanvasChoices {
	/** The layers shown, over the picture. */
	layers: boolean;
	/** The tours, as arrows from stop to stop. */
	tours: boolean;
}

/** A text card's width; its height follows its lines. */
export const TEXT_WIDTH = 260;
/** A note landmark's card. */
export const NOTE_SIZE: Size = { width: 320, height: 200 };
const LINE = 26;
const TEXT_PAD = 34;

/** Canvas's own colors: 1 red, 2 orange, 3 yellow, 4 green, 5 cyan, 6 purple. */
const STATUS_COLOR = { open: "1", resolved: "4" } as const;
const TOUR_COLORS = ["6", "5", "2", "3"];

/**
 * A color Canvas takes: "#rrggbb" as it is, "#rgb" spelled out, a palette color by
 * the value it falls back to; anything else, none.
 */
export function canvasColor(css: string): CanvasColor | undefined {
	const fallback = /^var\(\s*--[\w-]+\s*,\s*(#[0-9a-f]{3,6})\s*\)$/i.exec(css.trim());
	const value = (fallback ? fallback[1] : css).trim().toLowerCase();
	if (/^#[0-9a-f]{6}$/.test(value)) return value;
	const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(value);
	return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : undefined;
}

/** What a landmark's text card says: its name in bold, its review line, its link. */
export function cardText(landmark: BlockLandmark): string {
	const lines = [`**${landmarkName(landmark)}**`];
	if (landmark.status) lines.push(`${landmark.number ? `${landmark.number} · ` : ""}${STATUS_NAMES[landmark.status].name}`);
	else if (landmark.number) lines.push(landmark.number);
	if (landmark.link) lines.push(landmark.link);
	return lines.join("\n\n");
}

/** A random 16-hex-digit id, as Canvas makes them. */
export function randomId(): string {
	let id = "";
	for (let i = 0; i < 16; i++) id += Math.floor(Math.random() * 16).toString(16);
	return id;
}

const round = (n: number): number => Math.round(n);

/** The side of `from` that faces `to`, by which way is farther. */
function facing(from: Point, to: Point): CanvasSide {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
	return dy >= 0 ? "bottom" : "top";
}

const opposite: Record<CanvasSide, CanvasSide> = { top: "bottom", bottom: "top", left: "right", right: "left" };

/** The scene as a canvas: what's shown now, landmarks on hidden layers left out. */
export function sceneCanvas(input: CanvasInput, choices: CanvasChoices, newId: () => string = randomId): CanvasData {
	const { scene, notes, picture } = input;
	const nodes: CanvasNode[] = [];
	const edges: CanvasEdge[] = [];

	const pictureGroup = (path: string, label: string, at: Point, size: Size): CanvasNode => ({
		id: newId(),
		type: "group",
		label,
		background: path,
		backgroundStyle: "cover",
		x: round(at.x),
		y: round(at.y),
		width: Math.max(1, round(size.width)),
		height: Math.max(1, round(size.height)),
	});
	nodes.push(pictureGroup(picture.path, input.name, { x: 0, y: 0 }, picture.size));
	if (choices.layers) for (const { layer, path, at, size } of input.layers) nodes.push(pictureGroup(path, layer.name, at, size));

	const shown = shownLandmarks(scene, notes);
	// Groups first: Canvas draws them under the cards in them.
	const groups = new Map<string, CanvasNode>();
	for (const { ref, landmark } of shown) {
		if (landmark.shape.kind !== "area") continue;
		const box = bounds(landmark.shape.points);
		// Its own color, its review's, its terrain's, or the scene's.
		const color =
			canvasColor(landmark.color) ??
			(landmark.status ? STATUS_COLOR[landmark.status] : undefined) ??
			(landmark.terrain ? canvasColor(input.terrainColor?.(landmark.terrain) ?? "") : undefined) ??
			canvasColor(input.areaColor ?? "");
		const group: CanvasNode = {
			id: newId(),
			type: "group",
			label: landmarkName(landmark),
			x: round(box.x),
			y: round(box.y),
			width: Math.max(1, round(box.width)),
			height: Math.max(1, round(box.height)),
			...(color ? { color } : {}),
		};
		nodes.push(group);
		groups.set(refKey(ref), group);
	}

	// Where each landmark is on the canvas, for the tours' arrows: its card, or its group.
	const placed = new Map<string, { id: string; at: Point }>();
	for (const { ref, landmark } of shown) {
		const at = anchorOf(landmark.shape);
		const key = refKey(ref);
		const group = groups.get(key);
		const note = ref.kind === "note" ? (landmark as NoteLandmark).note : "";
		// An area named and nothing more is said by its group alone.
		if (group && !note && !landmark.link && !landmark.status && !landmark.number) {
			placed.set(key, { id: group.id, at });
			continue;
		}
		const color = canvasColor(landmark.color) ?? (landmark.status ? STATUS_COLOR[landmark.status] : undefined);
		const id = newId();
		if (note) {
			nodes.push({ id, type: "file", file: note, ...centered(at, NOTE_SIZE), ...(color ? { color } : {}) });
		} else {
			const text = cardText(landmark);
			const size = { width: TEXT_WIDTH, height: TEXT_PAD + LINE * text.split("\n\n").length };
			nodes.push({ id, type: "text", text, ...centered(at, size), ...(color ? { color } : {}) });
		}
		placed.set(key, { id, at });
	}

	if (choices.tours) {
		scene.tours.forEach((tour, t) => {
			const color = TOUR_COLORS[t % TOUR_COLORS.length];
			const stops = takeTour(tour, scene, notes)
				.places.map((place) => placed.get(refKey(place.ref)))
				.filter((p): p is { id: string; at: Point } => p !== undefined);
			for (let i = 1; i < stops.length; i++) {
				const from = stops[i - 1];
				const to = stops[i];
				if (from.id === to.id) continue;
				const side = facing(from.at, to.at);
				edges.push({
					id: newId(),
					fromNode: from.id,
					fromSide: side,
					toNode: to.id,
					toSide: opposite[side],
					toEnd: "arrow",
					color,
					...(i === 1 ? { label: tour.name } : {}),
				});
			}
		});
	}
	return { nodes, edges };
}

/** A box of a size centered on a point, in whole pixels. */
function centered(at: Point, size: Size): { x: number; y: number; width: number; height: number } {
	return { x: round(at.x - size.width / 2), y: round(at.y - size.height / 2), width: size.width, height: size.height };
}

/** The canvas file's text: tabs, as Obsidian writes them. */
export const canvasText = (data: CanvasData): string => JSON.stringify(data, null, "\t");
