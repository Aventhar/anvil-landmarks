/**
 * Grid presets: a grid's cells and style, kept under a name to add to any scene. A
 * few are built in; the user's own live in settings, and travel in the same export
 * files as units and travel modes. Plain code, no Obsidian.
 */

import { DEFAULT_GRID_STYLE, GridRule, Layer } from "./scene/types";
import { readGridRule } from "./scene/validate";
import { readGrid } from "./scene/values";
import { isColor } from "./scene/values";
import { gridText } from "./scene/write";

export interface GridPreset {
	name: string;
	/** The grid as a block writes it, without an offset: "hex 6 mi", "square 70". */
	grid: string;
	/** A CSS color, or "" for mid gray. */
	color: string;
	weight: number;
	/** 0 to 1. */
	opacity: number;
	major: number | null;
	labels: boolean;
	/** How distance is counted on it. */
	rule: GridRule;
}

const preset = (name: string, grid: string, more: Partial<GridPreset> = {}): GridPreset => ({
	name,
	grid,
	color: "",
	weight: 1,
	opacity: 0.4,
	major: null,
	labels: false,
	rule: "straight",
	...more,
});

/** Always offered, and can't be changed: the user's own are added after them. */
export const BUILT_IN_PRESETS: readonly GridPreset[] = [
	preset("Squares, 5 ft", "square 5 ft"),
	preset("Squares, 70 px", "square 70"),
	preset("Graph paper, 1 cm", "square 1 cm", { major: 5, weight: 0.5, opacity: 0.3 }),
	preset("Dot paper, 5 mm", "dots 5 mm", { opacity: 0.6 }),
	preset("Isometric dot paper, 5 mm", "triangle 5 mm dots", { opacity: 0.6 }),
	preset("Hexes, 1 mile", "hex 1 mi flat"),
	preset("Hexes, 6 miles", "hex 6 mi flat", { labels: true }),
	preset("Hexes, 70 px", "hex 70 pointy"),
];

/** Every preset offered: the built-in ones, then the user's own. */
export function allPresets(own: GridPreset[]): Array<{ preset: GridPreset; builtIn: boolean }> {
	return [...BUILT_IN_PRESETS.map((p) => ({ preset: p, builtIn: true })), ...own.map((p) => ({ preset: p, builtIn: false }))];
}

/** Whether a name is taken by a built-in preset or one of the user's own, other than `except`. */
export function presetNameTaken(name: string, own: GridPreset[], except?: GridPreset): boolean {
	const key = name.trim().toLowerCase();
	return allPresets(own).some(({ preset: p }) => p !== except && p.name.toLowerCase() === key);
}

/** A saved preset, or null for one without a name or a readable grid. The rest falls back to defaults. */
export function readGridPreset(saved: unknown): GridPreset | null {
	if (typeof saved !== "object" || saved === null) return null;
	const record = saved as Record<string, unknown>;
	const name = typeof record.name === "string" ? record.name.trim() : "";
	const grid = readGrid(record.grid);
	if (!name || "problem" in grid) return null;
	const color = typeof record.color === "string" && isColor(record.color.trim()) ? record.color.trim() : "";
	const number = (value: unknown, ok: (n: number) => boolean, fallback: number): number =>
		typeof value === "number" && ok(value) ? value : fallback;
	return {
		name,
		grid: gridText({ ...grid.value, offset: { x: 0, y: 0 }, angle: 0 }),
		color,
		weight: number(record.weight, (n) => n > 0 && n <= 20, 1),
		opacity: number(record.opacity, (n) => n >= 0 && n <= 1, 0.4),
		major: typeof record.major === "number" && Number.isInteger(record.major) && record.major >= 2 ? record.major : null,
		labels: record.labels === true,
		rule: (typeof record.rule === "string" ? readGridRule(record.rule) : null) ?? "straight",
	};
}

/** A grid layer made from a preset, named as given. */
export function presetLayer(p: GridPreset, name: string): Layer {
	const grid = readGrid(p.grid);
	return {
		name,
		content: {
			kind: "grid",
			grid: "problem" in grid ? { kind: "square", size: 70, unit: "", orientation: "flat", offset: { x: 0, y: 0 }, angle: 0 } : grid.value,
			style: { ...DEFAULT_GRID_STYLE, color: p.color, weight: p.weight, major: p.major, labels: p.labels, rule: p.rule },
		},
		at: { x: 0, y: 0 },
		size: null,
		scale: null,
		opacity: p.opacity,
		hidden: false,
		locked: false,
		zoom: null,
	};
}

/** A preset from a grid layer, under a name: its cells and style, without where it's lined up. */
export function presetFrom(layer: Layer, name: string): GridPreset | null {
	if (layer.content.kind !== "grid") return null;
	const { grid, style } = layer.content;
	return {
		name,
		grid: gridText({ ...grid, offset: { x: 0, y: 0 }, angle: 0 }),
		color: style.color,
		weight: style.weight,
		opacity: layer.opacity,
		major: style.major,
		labels: style.labels,
		rule: style.rule,
	};
}

/** A layer name not taken in the scene: "Grid", "Grid 2". */
export function freeLayerName(base: string, layers: Layer[]): string {
	const taken = (n: string): boolean => layers.some((l) => l.name.toLowerCase() === n.toLowerCase());
	if (!taken(base)) return base;
	for (let n = 2; ; n++) if (!taken(`${base} ${n}`)) return `${base} ${n}`;
}

/** How a preset reads in a list: "hex 6 mi flat, coordinates". */
export function describePreset(p: GridPreset): string {
	const parts = [p.grid];
	if (p.major) parts.push(`${/^dots\b|\bdots\b/.test(p.grid) ? "bigger" : "heavier"} every ${p.major}`);
	if (p.labels) parts.push("coordinates");
	if (p.rule !== "straight") parts.push(p.rule === "steps" ? "measured in steps" : "alternating diagonals");
	return parts.join(", ");
}
