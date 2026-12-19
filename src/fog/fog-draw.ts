/**
 * Drawing a fog layer: a sheet of its color over the picture, with a mask that cuts
 * the cleared areas and the clear strokes out of it, and puts cover strokes back, in
 * order. In picture pixels, as the grid layers are.
 */

import { FogContent, Layer, Point, Size } from "../scene/types";
import { FOG_COLOR, FogStroke, strokePath } from "./fog";

const SVG = "http://www.w3.org/2000/svg";

/** What a fog layer shows cleared: the areas' outlines, then the strokes. */
export interface FogShown {
	areas: Point[][];
	strokes: FogStroke[];
}

let masks = 0;

/** A stroke's path in a mask: white shows the fog, black clears it. */
function strokeEl(doc: Document, stroke: FogStroke): SVGPathElement {
	const path = doc.createElementNS(SVG, "path");
	path.setAttribute("d", strokePath(stroke.points));
	path.setAttribute("fill", "none");
	path.setAttribute("stroke", stroke.mode === "clear" ? "black" : "white");
	path.setAttribute("stroke-width", String(stroke.width));
	path.setAttribute("stroke-linecap", "round");
	path.setAttribute("stroke-linejoin", "round");
	return path;
}

/** Draws a fog layer into `el`, and returns its mask, to add strokes to as they're brushed. */
export function drawFog(el: HTMLElement, layer: Layer & { content: FogContent }, picture: Size, shown: FogShown): SVGMaskElement {
	const doc = el.ownerDocument;
	const id = `lm-fog-mask-${++masks}`;
	const svg = doc.createElementNS(SVG, "svg");
	svg.setAttribute("class", "lm-layer lm-fog");
	svg.setAttribute("aria-hidden", "true");
	svg.setAttribute("data-layer", layer.name);
	svg.setCssProps({ "--lm-layer-opacity": String(layer.opacity) });
	// Soft edges blur the fog once masked. The sheet and its mask reach past the
	// picture, so the blur doesn't fade the fog at the picture's own edges.
	const soft = layer.content.soft;
	const margin = soft * 3;
	const size = { x: String(-margin), y: String(-margin), width: String(picture.width + 2 * margin), height: String(picture.height + 2 * margin) };
	const mask = doc.createElementNS(SVG, "mask");
	mask.setAttribute("id", id);
	mask.setAttribute("maskUnits", "userSpaceOnUse");
	for (const [key, value] of Object.entries(size)) mask.setAttribute(key, value);
	const all = doc.createElementNS(SVG, "rect");
	for (const [key, value] of Object.entries(size)) all.setAttribute(key, value);
	all.setAttribute("fill", "white");
	mask.appendChild(all);
	for (const area of shown.areas) {
		const polygon = doc.createElementNS(SVG, "polygon");
		polygon.setAttribute("points", area.map((p) => `${p.x},${p.y}`).join(" "));
		polygon.setAttribute("fill", "black");
		mask.appendChild(polygon);
	}
	for (const stroke of shown.strokes) mask.appendChild(strokeEl(doc, stroke));
	const defs = doc.createElementNS(SVG, "defs");
	defs.appendChild(mask);
	svg.appendChild(defs);
	const sheet = doc.createElementNS(SVG, "rect");
	for (const [key, value] of Object.entries(size)) sheet.setAttribute(key, value);
	sheet.setAttribute("class", "lm-fog-sheet");
	sheet.setAttribute("fill", layer.content.color || FOG_COLOR);
	sheet.setAttribute("mask", `url(#${id})`);
	if (soft > 0) {
		const filter = doc.createElementNS(SVG, "filter");
		filter.setAttribute("id", `${id}-soft`);
		filter.setAttribute("filterUnits", "userSpaceOnUse");
		for (const [key, value] of Object.entries(size)) filter.setAttribute(key, value);
		const blur = doc.createElementNS(SVG, "feGaussianBlur");
		blur.setAttribute("stdDeviation", String(soft / 2));
		filter.appendChild(blur);
		defs.appendChild(filter);
		const group = doc.createElementNS(SVG, "g");
		group.setAttribute("filter", `url(#${id}-soft)`);
		group.appendChild(sheet);
		svg.appendChild(group);
	} else svg.appendChild(sheet);
	el.appendChild(svg);
	return mask;
}

/** Adds a stroke being brushed to a fog's mask, or redraws the last one as it grows. */
export function showStroke(mask: SVGMaskElement, stroke: FogStroke, growing: SVGPathElement | null): SVGPathElement {
	if (growing) {
		growing.setAttribute("d", strokePath(stroke.points));
		return growing;
	}
	const path = strokeEl(mask.ownerDocument, stroke);
	mask.appendChild(path);
	return path;
}
