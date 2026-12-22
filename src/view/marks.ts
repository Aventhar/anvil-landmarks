/**
 * Drawing a landmark on the scene: a round pin with its icon, and its label below.
 * Marks sit in the stage at their picture position and are scaled back by the zoom,
 * so they stay the same size on screen however far in or out the view is.
 */

import { STATUS_NAMES, badgeText } from "../review";
import { App, getIcon, setIcon } from "obsidian";
import { fontFamilyCss } from "../kit/glyphs";
import { BlockLandmark, LandmarkIcon, LandmarkShape, Point } from "../scene/types";
import { anchorOf, pointsAttr } from "./shapes";
import { landmarkName } from "../editor/draft";
import { PIN_PIXELS, labelLookCss, pinShapeClasses } from "../look";

/** The icon a landmark without one is drawn with, and one whose icon can't be found. */
export const DEFAULT_ICON = "map-pin";

/** Obsidian's id for a Lucide icon written by name: "anchor" → "lucide-anchor". Null if there's none. */
export function lucideId(name: string): string | null {
	for (const id of [`lucide-${name}`, name]) if (getIcon(id)) return id;
	return null;
}

/**
 * Draws a landmark's icon into `el`. A Lucide icon, an emoji, a picture from the vault
 * (SVG or raster), or a character in a font. What can't be found is drawn as the
 * default pin, marked missing, so the landmark is never lost from the scene.
 */
export function drawIcon(el: HTMLElement, icon: LandmarkIcon | null, app: App, sourcePath: string): void {
	el.empty();
	const fallback = (missing: boolean): void => {
		setIcon(el, DEFAULT_ICON);
		el.toggleClass("lm-icon-missing", missing);
	};
	if (!icon) return fallback(false);
	switch (icon.kind) {
		case "lucide": {
			const id = lucideId(icon.name);
			if (!id) return fallback(true);
			setIcon(el, id);
			return;
		}
		case "emoji":
			el.addClass("lm-icon-text");
			el.setText(icon.char);
			return;
		case "glyph": {
			el.addClass("lm-icon-text");
			const family = fontFamilyCss(icon.font);
			if (family) el.setCssProps({ "--lm-icon-font": family });
			el.setText(icon.char);
			return;
		}
		case "image": {
			const file = app.metadataCache.getFirstLinkpathDest(icon.path, sourcePath) ?? app.vault.getFileByPath(icon.path);
			if (!file) return fallback(true);
			el.createEl("img", { cls: "lm-icon-image", attr: { src: app.vault.getResourcePath(file), alt: "", draggable: "false" } });
			return;
		}
	}
}

/**
 * One mark: a focusable pin and label, named for screen readers. The label sits below
 * the pin unless the look or the landmark puts it at another side or corner. A point's sits on it;
 * an area's in its middle and a path's halfway along, where an area or path with a
 * label and no icon shows just the label, and one with neither a small dot.
 */
export function drawMark(parent: HTMLElement, landmark: BlockLandmark, key: string, app: App, sourcePath: string): HTMLElement {
	const { shape } = landmark;
	const name = landmarkName(landmark);
	const mark = parent.createDiv({
		cls: `lm-mark is-${shape.kind}`,
		attr: { tabindex: "0", role: "button", "aria-label": name, "data-key": key },
	});
	placeMark(mark, anchorOf(shape));
	if (landmark.color) mark.setCssProps({ "--lm-mark-color": landmark.color });
	if (landmark.size) mark.setCssProps({ "--lm-mark-pin": `${PIN_PIXELS[landmark.size].pin}px`, "--lm-mark-icon": `${PIN_PIXELS[landmark.size].icon}px` });
	if (landmark.pinBackground) mark.setCssProps({ "--lm-mark-pin-background": landmark.pinBackground });
	if (landmark.iconColor) mark.setCssProps({ "--lm-mark-icon-color": landmark.iconColor });
	// Its own pin shape, over the scene's.
	if (landmark.pinShape) {
		mark.addClass("has-pin-shape");
		for (const [cls, on] of Object.entries(pinShapeClasses("is-pin", landmark.pinShape))) mark.toggleClass(cls, on);
	}
	const point = shape.kind === "point";
	if (point || landmark.icon) {
		const pin = mark.createDiv({ cls: "lm-mark-pin", attr: { "aria-hidden": "true" } });
		drawIcon(pin.createSpan({ cls: "lm-mark-icon" }), landmark.icon, app, sourcePath);
	} else if (!landmark.label) {
		mark.createDiv({ cls: "lm-mark-dot", attr: { "aria-hidden": "true" } });
	}
	mark.toggleClass("is-plain", !point && !landmark.icon && landmark.label !== "");
	if (landmark.label) {
		mark.createDiv({ cls: "lm-mark-label", text: landmark.label, attr: { "aria-hidden": "true" } });
		// Its own label settings, over the scene's.
		if (landmark.labelLook) {
			const css = labelLookCss(landmark.labelLook);
			mark.setCssProps(css.props);
			for (const [cls, on] of Object.entries(css.classes)) mark.toggleClass(cls, on);
		}
	}
	// In a review: its number on a badge, and resolved ones faded with a check.
	if (landmark.status) mark.addClass(`is-review-${landmark.status}`);
	const number = badgeText(landmark.number);
	if (number || landmark.status === "resolved") {
		const badge = mark.createDiv({ cls: "lm-mark-badge", attr: { "aria-hidden": "true" } });
		if (number) badge.setText(number);
		else setIcon(badge, "check");
	}
	if (landmark.status) mark.setAttribute("aria-label", `${number ? `${number}. ` : ""}${name}, ${STATUS_NAMES[landmark.status].name.toLowerCase()}`);
	return mark;
}

/** Puts a mark at a place on the picture. */
export function placeMark(mark: HTMLElement, at: Point): void {
	mark.setCssProps({ "--lm-mark-x": `${at.x}px`, "--lm-mark-y": `${at.y}px` });
}

const SVG = "http://www.w3.org/2000/svg";

/**
 * An area or path drawn on the picture, in an SVG the picture's size: an area as a
 * filled outline, a path as a line, with a wider see-through line along it so it's
 * easy to point at. Lines stay the same width on screen at any zoom.
 */
export function drawShape(svg: SVGSVGElement, shape: LandmarkShape, key: string, roadWidth: number | null = null): SVGGElement | null {
	if (shape.kind === "point") return null;
	const doc = svg.ownerDocument;
	const group = doc.createElementNS(SVG, "g");
	group.setAttribute("class", `lm-shape is-${shape.kind}`);
	group.setAttribute("data-key", key);
	const tag = shape.kind === "area" ? "polygon" : "polyline";
	// A road shows the ground it covers: a band its width, on the picture, under its line.
	if (shape.kind === "path" && roadWidth) {
		const band = doc.createElementNS(SVG, tag);
		band.setAttribute("class", "lm-shape-road");
		band.setAttribute("stroke-width", String(roadWidth));
		group.appendChild(band);
	}
	for (const part of shape.kind === "path" ? ["lm-shape-hit", "lm-shape-line"] : ["lm-shape-line"]) {
		const el = doc.createElementNS(SVG, tag);
		el.setAttribute("class", part);
		group.appendChild(el);
	}
	svg.appendChild(group);
	reshapeShape(group, shape);
	return group;
}

/** Moves an area's or path's drawing to new points. */
export function reshapeShape(group: SVGGElement, shape: LandmarkShape): void {
	if (shape.kind === "point") return;
	const points = pointsAttr(shape.points);
	for (const el of Array.from(group.children)) el.setAttribute("points", points);
}

/** A new SVG for shapes, filling the stage. */
export function shapesSvg(parent: HTMLElement): SVGSVGElement {
	const svg = parent.ownerDocument.createElementNS(SVG, "svg");
	svg.setAttribute("class", "lm-shapes");
	svg.setAttribute("aria-hidden", "true");
	parent.appendChild(svg);
	return svg;
}

/** A circle on the picture, for measuring a radius: its outline, and the line from its center. */
export function drawCircle(svg: SVGSVGElement, center: Point, edge: Point): SVGGElement {
	const doc = svg.ownerDocument;
	const group = doc.createElementNS(SVG, "g");
	group.setAttribute("class", "lm-shape is-area is-circle");
	const circle = doc.createElementNS(SVG, "circle");
	circle.setAttribute("class", "lm-shape-line");
	circle.setAttribute("cx", String(center.x));
	circle.setAttribute("cy", String(center.y));
	circle.setAttribute("r", String(Math.hypot(edge.x - center.x, edge.y - center.y)));
	const line = doc.createElementNS(SVG, "polyline");
	line.setAttribute("class", "lm-shape-line is-radius");
	line.setAttribute("points", pointsAttr([center, edge]));
	group.append(circle, line);
	svg.appendChild(group);
	return group;
}

/** A figure written on the picture beside what's measured, the same size at any zoom. */
export function drawFigure(parent: HTMLElement, at: Point, text: string): HTMLElement {
	const el = parent.createDiv({ cls: "lm-figure", attr: { "aria-hidden": "true" } });
	el.createSpan({ text });
	placeMark(el, at);
	return el;
}
