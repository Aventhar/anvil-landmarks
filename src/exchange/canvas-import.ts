/**
 * A scene from an Obsidian Canvas (JSON Canvas 1.0): the reverse of canvas.ts, for a
 * canvas exported from a scene and changed, or one laid out by hand over a map.
 *
 * - The picture is the biggest picture on the canvas: a group with a picture behind
 *   it (as exports make them), or a picture file's card. Every place is measured from
 *   its top-left corner, scaled from the canvas to the picture's own pixels.
 * - Other pictures over it become image layers, at their place and size.
 * - Groups without a picture become areas, named by their label.
 * - Text cards become point landmarks: the first line is the name, a [[link]] or a web
 *   address the link, and "Open" or "Resolved" (with a number before it, "3 · Open")
 *   the review status. A card named as a group is that area's, not a point of its own.
 * - Note cards become point landmarks linking to the note.
 * - Arrows become tours: those of a color, followed from the card nothing of that color
 *   points to, named by an arrow's label.
 *
 * Plain code, no Obsidian, so it's tested on its own: the caller reads the file and
 * the pictures' sizes.
 */

import { BlockLandmark, Layer, Point, ReviewStatus, Scene, Size, Tour } from "../scene/types";
import { readSceneBlock } from "../scene/read";
import { yamlString } from "../scene/write";
import { isPicture } from "../kit/pictures";

/** The parts of a canvas read here; anything else in the file is ignored. */
export interface ReadCanvasNode {
	id: string;
	type: string;
	x: number;
	y: number;
	width: number;
	height: number;
	color?: string;
	text?: string;
	file?: string;
	label?: string;
	background?: string;
}

export interface ReadCanvasEdge {
	fromNode: string;
	toNode: string;
	color?: string;
	label?: string;
}

export interface ReadCanvas {
	nodes: ReadCanvasNode[];
	edges: ReadCanvasEdge[];
}

/** A canvas file's text, read: its nodes and edges, those that make sense. */
export function readCanvas(text: string): ReadCanvas | { problem: string } {
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		return { problem: "isn't a canvas that can be read." };
	}
	const record = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
	if (!record) return { problem: "isn't a canvas that can be read." };
	const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
	const nodes: ReadCanvasNode[] = [];
	for (const n of Array.isArray(record.nodes) ? record.nodes : []) {
		const node = (n ?? {}) as Record<string, unknown>;
		const [x, y, width, height] = [node.x, node.y, node.width, node.height];
		if (typeof node.id !== "string" || typeof node.type !== "string") continue;
		if (![x, y, width, height].every((v) => typeof v === "number" && Number.isFinite(v))) continue;
		nodes.push({
			id: node.id,
			type: node.type,
			x: x as number,
			y: y as number,
			width: width as number,
			height: height as number,
			color: str(node.color),
			text: str(node.text),
			file: str(node.file),
			label: str(node.label),
			background: str(node.background),
		});
	}
	const edges: ReadCanvasEdge[] = [];
	for (const e of Array.isArray(record.edges) ? record.edges : []) {
		const edge = (e ?? {}) as Record<string, unknown>;
		if (typeof edge.fromNode !== "string" || typeof edge.toNode !== "string") continue;
		edges.push({ fromNode: edge.fromNode, toNode: edge.toNode, color: str(edge.color), label: str(edge.label) });
	}
	return { nodes, edges };
}

/** A node's picture, if it is one: a group's background, or a picture file's card. */
export function pictureOf(node: ReadCanvasNode): string | null {
	if (node.type === "group" && node.background) return node.background;
	if (node.type === "file" && node.file && isPicture(node.file)) return node.file;
	return null;
}

/** The node the scene's picture comes from: the biggest picture on the canvas. */
export function pictureNode(canvas: ReadCanvas): ReadCanvasNode | null {
	let best: ReadCanvasNode | null = null;
	for (const node of canvas.nodes) {
		if (!pictureOf(node)) continue;
		if (!best || node.width * node.height > best.width * best.height) best = node;
	}
	return best;
}

/** What a canvas became, and what was left out. */
export interface CanvasScene {
	scene: Scene;
	/** "2 arrows that join nothing on the scene", for the import's notice. */
	skipped: string[];
}

/** A card's text as a landmark: name, link and review status. */
export function readCard(text: string): { label: string; link: string; status: ReviewStatus | null; number: string } {
	const lines = text
		.split(/\n/)
		.map((l) => l.trim())
		.filter(Boolean);
	const plain = (line: string): string => line.replace(/^#+\s*/, "").replace(/^\*\*(.*)\*\*$/, "$1").replace(/^__(.*)__$/, "$1").trim();
	let link = "";
	let status: ReviewStatus | null = null;
	let number = "";
	let label = "";
	for (const line of lines) {
		const wiki = /^!?\[\[[^\]]+\]\]$/.exec(line);
		if (!link && (wiki || /^https?:\/\/\S+$/.test(line))) {
			link = line.replace(/^!/, "");
			continue;
		}
		const review = /^(?:(.+?)\s*·\s*)?(open|resolved)$/i.exec(line);
		if (!status && review && label) {
			status = review[2].toLowerCase() === "open" ? "open" : "resolved";
			number = review[1]?.trim() ?? "";
			continue;
		}
		if (!label) label = plain(line);
	}
	return { label: label || link.replace(/^\[\[|\]\]$/g, "").split("|").pop() || "", link, status, number };
}

/** The Canvas colors' own numbers, as CSS colors near what Canvas shows. */
const NUMBERED: Record<string, string> = { "1": "#e93147", "2": "#ec7500", "3": "#e0ac00", "4": "#08b94e", "5": "#00bfbc", "6": "#a882ff" };

/** A canvas color as a landmark's: "#rrggbb" as it is, a numbered one as its color. */
export function colorOfCanvas(color: string | undefined): string {
	if (!color) return "";
	if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
	return NUMBERED[color] ?? "";
}

const STATUS_COLORS = new Set(["1", "4"]);

function blankLandmark(shape: BlockLandmark["shape"], label: string): BlockLandmark {
	return { shape, label, aliases: [], link: "", icon: null, layer: "", id: "", zoom: null, color: "", size: null, status: null, number: "", terrain: "", width: null };
}

/**
 * The scene a canvas makes. `pictureSize` is the picture's own size, so places on a
 * canvas where it was drawn bigger or smaller land where they should.
 */
export function canvasScene(canvas: ReadCanvas, picture: ReadCanvasNode, pictureSize: Size): CanvasScene {
	const path = pictureOf(picture) ?? "";
	const read = readSceneBlock(`picture: ${yamlString(path)}`).block;
	if (read?.kind !== "scene") throw new Error("A blank scene couldn't be made.");
	const scene: Scene = { ...read, size: { ...pictureSize } };
	const skipped: string[] = [];
	const k = pictureSize.width / picture.width;
	const toPicture = (x: number, y: number): Point => ({ x: Math.round((x - picture.x) * k), y: Math.round((y - picture.y) * k) });
	const center = (n: ReadCanvasNode): Point => toPicture(n.x + n.width / 2, n.y + n.height / 2);

	// Layers: the other pictures, the bigger lower, as Canvas draws groups.
	const layered = canvas.nodes
		.filter((n) => n.id !== picture.id && pictureOf(n))
		.sort((a, b) => b.width * b.height - a.width * a.height);
	const names = new Set<string>();
	const layerName = (wanted: string): string => {
		let name = wanted || "Layer";
		for (let i = 2; names.has(name.toLowerCase()); i++) name = `${wanted || "Layer"} ${i}`;
		names.add(name.toLowerCase());
		return name;
	};
	for (const node of layered) {
		const file = pictureOf(node) ?? "";
		const at = toPicture(node.x, node.y);
		const layer: Layer = {
			name: layerName(node.label || file.replace(/^.*\//, "").replace(/\.[^.]+$/, "")),
			content: { kind: "image", file },
			at,
			size: { width: Math.round(node.width * k), height: Math.round(node.height * k) },
			scale: null,
			opacity: 1,
			hidden: false,
			locked: false,
			zoom: null,
		};
		scene.layers.push(layer);
	}

	// Areas: groups without a picture, by the box round them.
	const byNode = new Map<string, number>();
	const areas = new Map<string, number>();
	for (const node of canvas.nodes) {
		if (node.type !== "group" || pictureOf(node)) continue;
		const a = toPicture(node.x, node.y);
		const b = toPicture(node.x + node.width, node.y + node.height);
		const landmark = blankLandmark(
			{
				kind: "area",
				points: [
					{ x: a.x, y: a.y },
					{ x: b.x, y: a.y },
					{ x: b.x, y: b.y },
					{ x: a.x, y: b.y },
				],
			},
			node.label?.trim() ?? ""
		);
		if (node.color && !STATUS_COLORS.has(node.color)) landmark.color = colorOfCanvas(node.color);
		byNode.set(node.id, scene.landmarks.length);
		if (landmark.label) areas.set(landmark.label.toLowerCase(), scene.landmarks.length);
		scene.landmarks.push(landmark);
	}

	// Cards: text and notes, as points; one named as an area is that area's.
	for (const node of canvas.nodes) {
		if (node.type === "text" && node.text?.trim()) {
			const card = readCard(node.text);
			const own = areas.get(card.label.toLowerCase());
			const landmark = own !== undefined ? scene.landmarks[own] : blankLandmark({ kind: "point", at: center(node) }, card.label);
			landmark.link ||= card.link;
			landmark.status ??= card.status;
			landmark.number ||= card.number;
			if (node.color && !landmark.color && !(card.status && STATUS_COLORS.has(node.color))) landmark.color = colorOfCanvas(node.color);
			if (own === undefined) scene.landmarks.push(landmark);
			byNode.set(node.id, own ?? scene.landmarks.length - 1);
		} else if (node.type === "file" && node.file && !isPicture(node.file)) {
			const name = node.file.replace(/^.*\//, "").replace(/\.md$/i, "");
			const landmark = blankLandmark({ kind: "point", at: center(node) }, name);
			landmark.link = `[[${node.file.replace(/\.md$/i, "")}|${name}]]`;
			if (node.color) landmark.color = colorOfCanvas(node.color);
			byNode.set(node.id, scene.landmarks.length);
			scene.landmarks.push(landmark);
		} else if (node.type !== "group" && !pictureOf(node)) {
			skipped.push(node.type === "link" ? "a web page card" : `a ${node.type} card`);
		}
	}

	scene.tours = toursOf(canvas.edges, byNode, scene, skipped);
	return { scene, skipped };
}

/** The arrows of each color as a tour, stop after stop. */
function toursOf(edges: ReadCanvasEdge[], byNode: Map<string, number>, scene: Scene, skipped: string[]): Tour[] {
	const usable = edges.filter((e) => byNode.has(e.fromNode) && byNode.has(e.toNode));
	if (usable.length < edges.length) {
		const n = edges.length - usable.length;
		skipped.push(n === 1 ? "an arrow that joins something that isn't a landmark" : `${n} arrows that join things that aren't landmarks`);
	}
	const colors = [...new Set(usable.map((e) => e.color ?? ""))];
	const tours: Tour[] = [];
	const taken = new Set<string>();
	for (const color of colors) {
		const own = usable.filter((e) => (e.color ?? "") === color);
		const into = new Set(own.map((e) => e.toNode));
		const used = new Set<ReadCanvasEdge>();
		let start: ReadCanvasEdge | undefined = own.find((e) => !into.has(e.fromNode)) ?? own[0];
		while (start) {
			const nodes = [start.fromNode];
			let at: ReadCanvasEdge | undefined = start;
			while (at && !used.has(at)) {
				used.add(at);
				nodes.push(at.toNode);
				const from: string = at.toNode;
				at = own.find((e) => !used.has(e) && e.fromNode === from);
			}
			const label = own.find((e) => used.has(e) && e.label?.trim())?.label?.trim();
			let name = label || `Tour ${tours.length + 1}`;
			for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${label || "Tour"} ${i}`;
			taken.add(name.toLowerCase());
			const stops = nodes.map((id) => scene.landmarks[byNode.get(id) ?? -1]).filter((l): l is BlockLandmark => l !== undefined);
			for (const landmark of stops) if (!landmark.label) landmark.label = `Stop ${stops.indexOf(landmark) + 1}`;
			tours.push({ name, zoom: null, stops: stops.map((l) => ({ landmark: l.label, text: "", zoom: null })) });
			start = own.find((e) => !used.has(e) && !into.has(e.fromNode)) ?? own.find((e) => !used.has(e));
		}
	}
	return tours;
}

