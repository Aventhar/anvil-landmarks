/**
 * Measuring a scene: how its pixels become lengths and areas, and how they're written.
 * Plain code, no Obsidian, so it's tested on its own.
 */

import { Point, Scene } from "../scene/types";
import { pathLength, polygonArea } from "../view/shapes";
import { Unit, Units, pluralOf } from "./units";

/** Decimal places: a fixed number, or "auto", which shows fewer the bigger the number. */
export type Decimals = "auto" | 0 | 1 | 2 | 3;

export const DECIMALS: Decimals[] = ["auto", 0, 1, 2, 3];

/** What measuring needs from settings. */
export interface Measuring {
	units: Units;
	decimals: Decimals;
}

/** How a scene's pixels become lengths, in the unit they're shown in. */
export interface SceneRuler {
	/** How much of the unit one picture pixel is. */
	perPixel: number;
	/** The unit, or null for pixels, or for a scale in a unit the vault doesn't know. */
	unit: Unit | null;
	/** How the unit is written when it isn't known: "px", or the scale's unit as written. */
	written: string;
	/** Whether the scene has a scale: without one, everything is in pixels. */
	scaled: boolean;
	/** Why it isn't shown in the unit asked for, or "". */
	note: string;
}

/**
 * The ruler for a scene: from its scale, shown in `show` if given, else the scene's
 * `units`, else the scale's own unit. A unit that can't be shown falls back to the
 * scale's, saying why; a scale in a unit the vault doesn't know still measures, in that
 * unit as written.
 */
export function sceneRuler(scene: Pick<Scene, "scale" | "units">, units: Units, show = ""): SceneRuler {
	const { scale } = scene;
	if (!scale) return { perPixel: 1, unit: null, written: "px", scaled: false, note: "" };
	const perPixel = scale.amount / scale.pixels;
	const from = units.find(scale.unit);
	const wanted = (show || scene.units).trim();
	if (!from) {
		const note = wanted && wanted !== scale.unit ? `The scale's unit, ${scale.unit}, isn't one this vault knows, so it can't be shown in ${wanted}.` : "";
		return { perPixel, unit: null, written: scale.unit, scaled: true, note };
	}
	if (!wanted) return { perPixel, unit: from, written: scale.unit, scaled: true, note: "" };
	const to = units.find(wanted);
	if (!to) return { perPixel, unit: from, written: scale.unit, scaled: true, note: `"${wanted}" isn't a unit this vault knows.` };
	if (to.root !== from.root) {
		return { perPixel, unit: from, written: scale.unit, scaled: true, note: `${scale.unit} doesn't convert to ${wanted}.` };
	}
	return { perPixel: (perPixel * from.factor) / to.factor, unit: to, written: wanted, scaled: true, note: "" };
}

/** A number as people read it: grouped thousands, and the decimals asked for. */
export function formatNumber(value: number, decimals: Decimals): string {
	const places = decimals === "auto" ? autoPlaces(value) : decimals;
	return value.toLocaleString("en-US", { maximumFractionDigits: places, minimumFractionDigits: decimals === "auto" ? 0 : places });
}

function autoPlaces(value: number): number {
	const size = Math.abs(value);
	if (size >= 100) return 0;
	if (size >= 10) return 1;
	if (size >= 1) return 2;
	return 3;
}

/** How a unit is written after an amount: its symbol, or its name, one or many. */
function unitText(ruler: SceneRuler, amount: number): string {
	const { unit } = ruler;
	if (!unit) return ruler.written;
	if (unit.def.symbol) return unit.def.symbol;
	return amount === 1 ? unit.def.name : pluralOf(unit.def);
}

/** "3.25 m", "1,200 km", "86 px". */
export function lengthText(pixels: number, ruler: SceneRuler, decimals: Decimals): string {
	const amount = pixels * ruler.perPixel;
	const shown = formatNumber(amount, decimals);
	return `${shown} ${unitText(ruler, Number(shown.replace(/,/g, "")))}`;
}

/** "42.6 m²", "3 sq leagues", "1,600 px²". */
export function areaText(squarePixels: number, ruler: SceneRuler, decimals: Decimals): string {
	const amount = squarePixels * ruler.perPixel * ruler.perPixel;
	const shown = formatNumber(amount, decimals);
	const { unit } = ruler;
	if (unit && !unit.def.symbol) return `${shown} sq ${Number(shown.replace(/,/g, "")) === 1 ? unit.def.name : pluralOf(unit.def)}`;
	return `${shown} ${unit ? unit.def.symbol : ruler.written}²`;
}

/** What can be measured: a straight line, a path, an area, or a circle from its centre to its edge. */
export type MeasureKind = "ruler" | "path" | "area" | "radius";

export interface Figure {
	label: string;
	value: string;
}

/** The figures for something measured: a length; an area and perimeter; a radius and the circle's area. */
export function figures(kind: MeasureKind, points: Point[], ruler: SceneRuler, decimals: Decimals): Figure[] {
	const length = (px: number): string => lengthText(px, ruler, decimals);
	switch (kind) {
		case "ruler":
		case "path": {
			const total = pathLength(points);
			if (kind === "path" && points.length > 2) {
				const last = pathLength(points.slice(-2));
				return [
					{ label: "Length", value: length(total) },
					{ label: "Last leg", value: length(last) },
				];
			}
			return [{ label: "Length", value: length(total) }];
		}
		case "area": {
			const perimeter = points.length > 1 ? pathLength([...points, points[0]]) : 0;
			return [
				{ label: "Area", value: areaText(polygonArea(points), ruler, decimals) },
				{ label: "Perimeter", value: length(perimeter) },
			];
		}
		case "radius": {
			const radius = points.length > 1 ? pathLength(points.slice(0, 2)) : 0;
			return [
				{ label: "Radius", value: length(radius) },
				{ label: "Area", value: areaText(Math.PI * radius * radius, ruler, decimals) },
			];
		}
	}
}

/** Figures as one line of text, for copying and for labels: "Area 42.6 m² · Perimeter 27 m". */
export function figuresText(list: Figure[]): string {
	return list.map((f) => `${f.label} ${f.value}`).join(" · ");
}
