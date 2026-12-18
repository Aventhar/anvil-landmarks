/**
 * Drawing a scene's layers on the stage, between the picture and its shapes, in order:
 * the first layer lowest. Image and drawing layers are pictures laid over the picture;
 * grid layers are lines worked out by grid.ts; groups only gather landmarks, so they
 * draw nothing.
 */

import { App, TFile } from "obsidian";
import { Layer, Scene, Size } from "../scene/types";
import { Units, convert } from "../measure/units";
import { findPicture } from "./picture";
import { drawGrid, gridPixels } from "./grid";
import { FogShown, drawFog } from "../fog/fog-draw";

const SVG = "http://www.w3.org/2000/svg";

/** A grid layer's cell size in picture pixels, or why there's none. */
export function gridLayerPixels(layer: Layer, scene: Scene, units: Units): { pixels: number } | { problem: string } | null {
	if (layer.content.kind !== "grid") return null;
	return gridPixels(layer.content.grid, scene, units);
}

/**
 * How many picture pixels one of an image layer's own pixels covers, when the layer
 * has a scale of its own: "100 px = 1 mi" over a picture of "10 px = 1 mi" is 0.1.
 * 1 when either has no scale, or they don't convert.
 */
export function layerRatio(layer: Layer, scene: Scene, units: Units): number {
	const own = layer.scale;
	const picture = scene.scale;
	if (!own || !picture) return 1;
	const from = units.find(own.unit);
	const to = units.find(picture.unit);
	const amount = own.unit === picture.unit ? own.amount : from && to ? convert(own.amount, from, to) : null;
	if (amount === null) return 1;
	// own.pixels of the layer is `amount` of the picture's unit, which is this many picture pixels:
	return (amount * (picture.pixels / picture.amount)) / own.pixels;
}

/**
 * Draws every layer into `el`, emptying it first, and frames into `framesEl`, over the
 * shapes. Returns what couldn't be drawn, as sentences naming the layer.
 */
export function drawLayers(
	el: HTMLElement,
	framesEl: HTMLElement,
	scene: Scene,
	picture: Size,
	app: App,
	sourcePath: string,
	units: Units,
	drawingSvg?: (file: string) => string | null,
	fogOf?: (layer: Layer) => FogShown,
	fogMasks?: Map<string, SVGMaskElement>
): string[] {
	el.empty();
	framesEl.empty();
	const problems: string[] = [];
	for (const layer of scene.layers) {
		if (layer.hidden) continue;
		const { content } = layer;
		if (content.kind === "group") continue;
		if (content.kind === "fog") {
			const mask = drawFog(el, { ...layer, content }, picture, fogOf?.(layer) ?? { areas: [], strokes: [] });
			fogMasks?.set(layer.name, mask);
			continue;
		}
		if (content.kind === "frame") {
			const file = findPicture(app, content.file, sourcePath);
			if (!file) {
				problems.push(`The frame "${layer.name}" shows "${content.file}", which isn't in the vault.`);
				continue;
			}
			// Stretched over the whole picture, whatever its own size.
			const img = framesEl.createEl("img", {
				cls: "lm-layer lm-frame",
				attr: { src: app.vault.getResourcePath(file), alt: "", draggable: "false", "data-layer": layer.name },
			});
			img.setCssProps({ "--lm-layer-width": `${picture.width}px`, "--lm-layer-height": `${picture.height}px`, "--lm-layer-opacity": String(layer.opacity) });
			continue;
		}
		if (content.kind === "image" || content.kind === "drawing") {
			// A drawing being edited shows as the editor has it, saved or not.
			const unsaved = content.kind === "drawing" ? (drawingSvg?.(content.file) ?? null) : null;
			const file = unsaved === null ? findPicture(app, content.file, sourcePath) : null;
			if (unsaved === null && !file) {
				problems.push(`The layer "${layer.name}" shows "${content.file}", which isn't in the vault.`);
				continue;
			}
			const src = unsaved !== null ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(unsaved)}` : app.vault.getResourcePath(file as TFile);
			const img = el.createEl("img", {
				cls: "lm-layer lm-layer-image",
				attr: { src, alt: "", draggable: "false" },
			});
			img.setAttribute("data-layer", layer.name);
			img.setCssProps({ "--lm-layer-x": `${layer.at.x}px`, "--lm-layer-y": `${layer.at.y}px`, "--lm-layer-opacity": String(layer.opacity) });
			const size = (width: number, height: number): void => img.setCssProps({ "--lm-layer-width": `${width}px`, "--lm-layer-height": `${height}px` });
			if (layer.size) size(layer.size.width, layer.size.height);
			else {
				const ratio = layerRatio(layer, scene, units);
				img.addEventListener("load", () => size(img.naturalWidth * ratio, img.naturalHeight * ratio));
			}
			continue;
		}
		const cell = gridPixels(content.grid, scene, units);
		if ("problem" in cell) {
			problems.push(`The grid "${layer.name}" ${cell.problem}`);
			continue;
		}
		const drawing = drawGrid(content.grid, cell.pixels, picture, content.style);
		if ("problem" in drawing) {
			problems.push(`The grid "${layer.name}" ${drawing.problem}`);
			continue;
		}
		const doc = el.ownerDocument;
		const svg = doc.createElementNS(SVG, "svg");
		svg.setAttribute("class", `lm-layer lm-grid is-${content.grid.kind}`);
		svg.setAttribute("aria-hidden", "true");
		svg.setAttribute("data-layer", layer.name);
		const { style } = content;
		svg.setCssProps({
			"--lm-layer-opacity": String(layer.opacity),
			"--lm-grid-weight": String(style.weight),
			...(style.color ? { "--lm-grid-color": style.color } : {}),
		});
		// Everything in one group, turned to the grid's angle when it has one.
		const turnedEl = doc.createElementNS(SVG, "g");
		if (drawing.transform) turnedEl.setAttribute("transform", drawing.transform);
		svg.appendChild(turnedEl);
		const path = (d: string, cls: string): void => {
			if (!d) return;
			const p = doc.createElementNS(SVG, "path");
			p.setAttribute("class", cls);
			p.setAttribute("d", d);
			turnedEl.appendChild(p);
		};
		path(drawing.lines, "lm-grid-line");
		path(drawing.major, "lm-grid-line is-major");
		if (drawing.labels.length) {
			const g = doc.createElementNS(SVG, "g");
			g.setAttribute("class", "lm-grid-labels");
			g.setAttribute("font-size", String(Math.round(drawing.fontSize * 100) / 100));
			for (const label of drawing.labels) {
				const text = doc.createElementNS(SVG, "text");
				text.setAttribute("x", String(Math.round(label.at.x * 100) / 100));
				text.setAttribute("y", String(Math.round(label.at.y * 100) / 100));
				if (content.grid.kind !== "hex") text.setAttribute("class", "is-corner");
				text.textContent = label.text;
				g.appendChild(text);
			}
			turnedEl.appendChild(g);
		}
		el.appendChild(svg);
		if (drawing.labelNote) problems.push(`The grid "${layer.name}": ${drawing.labelNote}`);
	}
	return problems;
}
