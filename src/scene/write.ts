/**
 * Writing a scene back as an `anvil-landmarks` block: the reverse of read.ts and
 * validate.ts. The editor saves through this, so the block it writes is the one a
 * person would write by hand: settings in the order DESIGN.md shows them, points as
 * "x, y", areas and paths as "x,y x,y", and anything at its default left out.
 *
 * Reading what this writes gives the same scene back (see test/write.test.ts).
 * Plain code, no Obsidian.
 */

import { compareText } from "../compare/compare";
import { labelLookEntries, lookLines } from "../look";
import { viewSizeText } from "./values";
import { currentColor } from "../palette-colors";
import { overlayPlaceText } from "../overlays";
import { SceneFence } from "./fences";
import { LayerSettings, OverlaySettings } from "./view-settings";
import { BlockLandmark, Calibration, DEFAULT_GRID_STYLE, Grid, LandmarkIcon, Layer, Overlay, Point, Scale, Scene, Size, Tour, ZoomRange } from "./types";

const RESERVED = /^(true|false|yes|no|on|off|null|~|y|n)$/i;
const NUMBERISH = /^[-+]?(\.\d+|\d+(\.\d*)?)([eE][-+]?\d+)?$|^0x[0-9a-f]+$|^[-+]?\.?(inf|nan)$/i;

/**
 * A string as YAML reads it back unchanged: bare when that's safe, otherwise in double
 * quotes, which JSON's quoting also satisfies.
 */
export function yamlString(value: string): string {
	const needsQuotes =
		value === "" ||
		value !== value.trim() ||
		RESERVED.test(value) ||
		NUMBERISH.test(value) ||
		/^[-?:,[\]{}#&*!|>'"%@`]/.test(value) ||
		/: |:$| #|[\n\r\t]/.test(value);
	return needsQuotes ? JSON.stringify(value) : value;
}

/** A name inside a [a, b] list, where a comma or a bracket would end it early. */
function flowString(value: string): string {
	return /[,[\]{}]/.test(value) ? JSON.stringify(value) : yamlString(value);
}

/** A number as written by hand: no trailing zeros, at most three decimals. */
export function num(value: number): string {
	return String(Math.round(value * 1000) / 1000);
}

const point = (p: Point): string => `${num(p.x)}, ${num(p.y)}`;
const points = (list: Point[]): string => list.map((p) => `${num(p.x)},${num(p.y)}`).join(" ");
const size = (s: Size): string => `${num(s.width)} x ${num(s.height)}`;
/** "70 px = 5 ft": a scale as the block writes it, before quoting. */
export function scaleText(s: Scale): string {
	return `${num(s.pixels)} px = ${num(s.amount)} ${s.unit}`;
}

const scale = (s: Scale): string => yamlString(scaleText(s));
const calibration = (c: Calibration): string =>
	yamlString(`${num(c.from.x)},${num(c.from.y)} ${num(c.to.x)},${num(c.to.y)} = ${num(c.amount)} ${c.unit}`);
const list = (names: string[]): string => `[${names.map(flowString).join(", ")}]`;

/** "150% to 400%", "from 150%", "up to 80%". */
export function zoomRangeText(r: ZoomRange): string {
	const pct = (n: number): string => `${num(Math.round(n * 10000) / 100)}%`;
	if (r.min !== null && r.max !== null) return `${pct(r.min)} to ${pct(r.max)}`;
	if (r.min !== null) return `from ${pct(r.min)}`;
	return r.max !== null ? `up to ${pct(r.max)}` : "";
}

/** "hex 1 mi flat dots offset 10,5": a hex grid always says which way it points. */
export function gridText(g: Grid): string {
	const unit = g.unit ? ` ${g.unit}` : "";
	const turn = g.kind === "hex" ? ` ${g.orientation}` : "";
	const dots = g.dots && (g.kind === "hex" || g.kind === "triangle") ? " dots" : "";
	const offset = g.offset.x || g.offset.y ? ` offset ${num(g.offset.x)},${num(g.offset.y)}` : "";
	const angle = g.angle ? ` angle ${num(g.angle)}` : "";
	return `${g.kind} ${num(g.size)}${unit}${turn}${dots}${offset}${angle}`;
}

/** A view's own settings for a layer, a line each, as the layer itself writes them. */
function layerSettingLines(s: LayerSettings): string[] {
	const lines: string[] = [];
	if (s.opacity !== undefined) lines.push(`opacity: ${num(s.opacity)}`);
	if (s.zoom !== undefined) lines.push(`zoom: ${s.zoom ? zoomRangeText(s.zoom) : "all"}`);
	if (s.grid) lines.push(`grid: ${yamlString(gridText(s.grid))}`);
	const color = s.style?.color ?? s.color;
	if (color !== undefined) lines.push(`color: ${color ? yamlString(currentColor(color)) : "default"}`);
	if (s.style?.weight !== undefined) lines.push(`weight: ${num(s.style.weight)}`);
	if (s.style?.major !== undefined) lines.push(`major: ${s.style.major ? num(s.style.major) : "none"}`);
	if (s.style?.labels !== undefined) lines.push(`labels: ${s.style.labels}`);
	if (s.style?.rule !== undefined) lines.push(`rule: ${s.style.rule}`);
	if (s.soft !== undefined) lines.push(`soft: ${num(s.soft)}`);
	return lines;
}

/** A view's own settings for an overlay. */
function overlaySettingLines(s: OverlaySettings): string[] {
	const lines: string[] = [];
	if (s.corner && s.offset) lines.push(`at: ${overlayPlaceText({ corner: s.corner, offset: s.offset })}`);
	if (s.width !== undefined) lines.push(`width: ${s.width ? num(s.width) : "default"}`);
	if (s.turned !== undefined) lines.push(`turned: ${num(s.turned)}`);
	return lines;
}

export function iconText(icon: LandmarkIcon): string {
	switch (icon.kind) {
		case "lucide":
			return `lucide:${icon.name}`;
		case "image":
			return `image:${icon.path}`;
		case "emoji":
			return `emoji:${icon.char}`;
		case "glyph":
			return `glyph:${icon.font}:${icon.char}`;
	}
}

function layerLines(layer: Layer): string[] {
	const lines = [`  - name: ${yamlString(layer.name)}`];
	const { content } = layer;
	if (content.kind === "image" || content.kind === "drawing") lines.push(`    ${content.kind}: ${yamlString(content.file)}`);
	if (content.kind === "image" && content.onTop) lines.push("    on-top: true");
	if (content.kind === "fog") {
		lines.push(`    fog: ${content.file ? yamlString(content.file) : "true"}`);
		if (content.cleared.length) lines.push(`    cleared: ${list(content.cleared)}`);
		if (content.color) lines.push(`    color: ${yamlString(currentColor(content.color))}`);
		if (content.soft) lines.push(`    soft: ${num(content.soft)}`);
	}
	if (content.kind === "grid") {
		lines.push(`    grid: ${yamlString(gridText(content.grid))}`);
		const { style } = content;
		if (style.color) lines.push(`    color: ${yamlString(currentColor(style.color))}`);
		if (style.weight !== DEFAULT_GRID_STYLE.weight) lines.push(`    weight: ${num(style.weight)}`);
		if (style.major) lines.push(`    major: ${num(style.major)}`);
		if (style.labels) lines.push("    labels: true");
		if (style.rule !== "straight") lines.push(`    rule: ${style.rule}`);
	}
	if (content.kind === "image" && content.stretched) lines.push("    size: picture");
	else {
		if (layer.at.x || layer.at.y) lines.push(`    at: ${point(layer.at)}`);
		if (layer.size) lines.push(`    size: ${size(layer.size)}`);
	}
	if (layer.scale) lines.push(`    scale: ${scale(layer.scale)}`);
	if (layer.opacity !== 1) lines.push(`    opacity: ${num(layer.opacity)}`);
	if (layer.hidden) lines.push("    hidden: true");
	if (layer.locked) lines.push("    locked: true");
	if (layer.zoom) lines.push(`    zoom: ${yamlString(zoomRangeText(layer.zoom))}`);
	return lines;
}

function landmarkLines(landmark: BlockLandmark): string[] {
	const { shape } = landmark;
	const lines = [shape.kind === "point" ? `  - at: ${point(shape.at)}` : `  - ${shape.kind}: ${points(shape.points)}`];
	if (landmark.label) lines.push(`    label: ${yamlString(landmark.label)}`);
	if (landmark.aliases.length) lines.push(`    aliases: ${list(landmark.aliases)}`);
	if (landmark.link) lines.push(`    link: ${yamlString(landmark.link)}`);
	if (landmark.icon) lines.push(`    icon: ${yamlString(iconText(landmark.icon))}`);
	if (landmark.layer) lines.push(`    layer: ${yamlString(landmark.layer)}`);
	if (landmark.id) lines.push(`    id: ${yamlString(landmark.id)}`);
	if (landmark.zoom) lines.push(`    zoom: ${yamlString(zoomRangeText(landmark.zoom))}`);
	if (landmark.color) lines.push(`    color: ${yamlString(currentColor(landmark.color))}`);
	if (landmark.size) lines.push(`    size: ${landmark.size}`);
	if (landmark.pinShape) lines.push(`    pin-shape: ${landmark.pinShape}`);
	if (landmark.pinBackground) lines.push(`    pin-background: ${yamlString(currentColor(landmark.pinBackground))}`);
	if (landmark.iconColor) lines.push(`    icon-color: ${yamlString(currentColor(landmark.iconColor))}`);
	for (const [key, value] of labelLookEntries(landmark.labelLook)) lines.push(`    ${key}: ${typeof value === "string" ? yamlString(value) : num(value)}`);
	if (landmark.status) lines.push(`    status: ${landmark.status}`);
	if (landmark.number) lines.push(`    number: ${yamlString(landmark.number)}`);
	if (landmark.terrain && shape.kind !== "point") lines.push(`    terrain: ${yamlString(landmark.terrain)}`);
	if (landmark.width && shape.kind === "path") lines.push(`    width: ${num(landmark.width)}`);
	return lines;
}

function overlayLines(overlay: Overlay): string[] {
	const lines = [`  - name: ${yamlString(overlay.name)}`];
	lines.push(overlay.content.kind === "image" ? `    image: ${yamlString(overlay.content.file)}` : "    scale-bar: true");
	lines.push(`    at: ${overlayPlaceText(overlay)}`);
	if (overlay.width) lines.push(`    width: ${num(overlay.width)}`);
	if (overlay.turned && overlay.content.kind === "image") lines.push(`    turned: ${num(overlay.turned)}`);
	if (overlay.hidden) lines.push("    hidden: true");
	if (overlay.locked) lines.push("    locked: true");
	return lines;
}

/** The block's text, without the fence markers. Ends with a line break. */
export function writeScene(scene: Scene): string {
	const lines: string[] = [];
	if (scene.format !== 1) lines.push(`format: ${scene.format}`);
	if (scene.id) lines.push(`id: ${yamlString(scene.id)}`);
	lines.push(`picture: ${yamlString(scene.picture)}`);
	if (scene.size) lines.push(`size: ${size(scene.size)}`);
	if (scene.scale) lines.push(`scale: ${scale(scene.scale)}`);
	if (scene.calibrated) lines.push(`calibrated: ${calibration(scene.calibrated)}`);
	if (scene.units) lines.push(`units: ${yamlString(scene.units)}`);
	if (scene.travel.length) lines.push(`travel: ${list(scene.travel)}`);
	if (scene.calendar) lines.push(`calendar: ${yamlString(scene.calendar)}`);
	if (scene.viewSize) lines.push(`view-size: ${viewSizeText(scene.viewSize)}`);
	if (scene.align !== "center") lines.push(`align: ${scene.align}`);
	lines.push(...lookLines(scene.look, yamlString));
	if (scene.layers.length) {
		lines.push("layers:");
		for (const layer of scene.layers) lines.push(...layerLines(layer));
	}
	if (scene.defaultLayers) {
		lines.push("default:");
		for (const layer of scene.defaultLayers) lines.push(...layerLines(layer));
		if (!scene.defaultLayers.length) lines[lines.length - 1] = "default: []";
	}
	if (scene.landmarks.length) {
		lines.push("landmarks:");
		for (const landmark of scene.landmarks) lines.push(...landmarkLines(landmark));
	}
	if (scene.overlays.length) {
		lines.push("overlays:");
		for (const overlay of scene.overlays) lines.push(...overlayLines(overlay));
	}
	const views = Object.entries(scene.views);
	if (views.length) {
		lines.push("views:");
		for (const [name, layers] of views) {
			const overlays = scene.viewOverlays[name];
			const own = scene.viewSettings?.[name];
			const ownLayers = Object.entries(own?.layers ?? {}).filter(([, settings]) => Object.keys(settings).length);
			const ownOverlays = Object.entries(own?.overlays ?? {}).filter(([, settings]) => Object.keys(settings).length);
			if (!overlays && !ownLayers.length && !ownOverlays.length) {
				lines.push(`  ${yamlString(name)}: ${list(layers)}`);
				continue;
			}
			lines.push(`  ${yamlString(name)}:`, `    layers: ${list(layers)}`);
			if (overlays) lines.push(`    overlays: ${list(overlays)}`);
			if (ownLayers.length) {
				lines.push("    layer-settings:");
				for (const [layer, settings] of ownLayers) lines.push(`      ${yamlString(layer)}:`, ...layerSettingLines(settings).map((l) => `        ${l}`));
			}
			if (ownOverlays.length) {
				lines.push("    overlay-settings:");
				for (const [overlay, settings] of ownOverlays) lines.push(`      ${yamlString(overlay)}:`, ...overlaySettingLines(settings).map((l) => `        ${l}`));
			}
		}
	}
	// Which view was shown matters only when views have settings of their own.
	if (scene.shownView && scene.shownView in scene.views && Object.keys(scene.viewSettings ?? {}).length) lines.push(`shown-view: ${yamlString(scene.shownView)}`);
	if (scene.compare) lines.push(`compare: ${yamlString(compareText(scene.compare))}`);
	if (scene.tours.length) {
		lines.push("tours:");
		for (const tour of scene.tours) lines.push(...tourLines(tour));
	}
	return `${lines.join("\n")}\n`;
}

/**
 * A note's text with one scene block's contents replaced, its fence markers and the
 * rest of the note left as they were. A block inside a list item keeps the item's
 * indent on every line.
 */
export function replaceFence(text: string, fence: SceneFence, source: string): string {
	const eol = text.includes("\r\n") ? "\r\n" : "\n";
	const lines = text.split(/\r?\n/);
	const indent = /^\s*/.exec(lines[fence.open])?.[0] ?? "";
	const body = source.replace(/\n$/, "").split("\n").map((line) => (line ? indent + line : line));
	// An unclosed fence runs to the end of the note: it gets its closing marker now.
	const marker = /^\s*(`{3,}|~{3,})/.exec(lines[fence.open])?.[1] ?? "```";
	const closing = fence.close < lines.length ? lines.slice(fence.close) : [indent + marker];
	return [...lines.slice(0, fence.open + 1), ...body, ...closing].join(eol);
}

/** A zoom as a tour writes it: 200%. */
export const zoomLevelText = (zoom: number): string => `${num(zoom * 100)}%`;

function tourLines(tour: Tour): string[] {
	const lines = [`  - name: ${yamlString(tour.name)}`];
	if (tour.zoom !== null) lines.push(`    zoom: ${zoomLevelText(tour.zoom)}`);
	if (!tour.stops.length) return [...lines, "    stops: []"];
	lines.push("    stops:");
	for (const stop of tour.stops) {
		// A stop with nothing of its own is just its landmark's name.
		if (!stop.text && stop.zoom === null) {
			lines.push(`      - ${yamlString(stop.landmark)}`);
			continue;
		}
		lines.push(`      - stop: ${yamlString(stop.landmark)}`);
		if (stop.text) lines.push(`        text: ${yamlString(stop.text)}`);
		if (stop.zoom !== null) lines.push(`        zoom: ${zoomLevelText(stop.zoom)}`);
	}
	return lines;
}

/**
 * A new scene block for a picture, as the Insert scene command puts it at the cursor:
 * on a line of its own, with a blank line before it when the cursor is partway along
 * one, and a line before it at the very top of a note, where Live Preview would
 * otherwise show the block raw with the cursor inside it.
 */
export function newSceneBlock(picture: string, cursor: { line: number; ch: number }): string {
	const before = cursor.ch > 0 ? "\n\n" : cursor.line === 0 ? "\n" : "";
	return `${before}\`\`\`anvil-landmarks\npicture: ${yamlString(picture)}\n\`\`\`\n`;
}
