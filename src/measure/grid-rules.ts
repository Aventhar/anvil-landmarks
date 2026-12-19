/**
 * Measuring on a grid, by its rule: a line or path counted in cells, as games and
 * plans count them, rather than as the crow flies. See DESIGN.md, "Measuring tools".
 * Plain code, no Obsidian, so it's tested on its own.
 */

import { Grid, GridRule, Point, Scene } from "../scene/types";
import { Cell, cellAt, gridPixels, hexSteps } from "../view/grid";
import { Units } from "./units";
import { TerrainPart, TerrainRegion, terrainAt } from "./terrain";

/**
 * Cells moved along a line through points, by a grid's rule. Steps count a diagonal as
 * one; alternating counts diagonals one, two, one, two over the whole line, not leg
 * by leg; on hexes, each hex is a step. Straight isn't counted in cells: null.
 */
export function gridCount(grid: Grid, s: number, points: Point[], rule: GridRule): number | null {
	if (rule === "straight" || grid.kind === "triangle" || !(s > 0) || points.length < 2) return null;
	const cells: Cell[] = points.map((p) => cellAt(grid, s, p));
	let total = 0;
	let diagonals = 0;
	for (let i = 1; i < cells.length; i++) {
		const [a, b] = [cells[i - 1], cells[i]];
		if (grid.kind === "hex") {
			total += hexSteps(grid, a, b);
			continue;
		}
		const across = Math.abs(b.col - a.col);
		const down = Math.abs(b.row - a.row);
		const diagonal = Math.min(across, down);
		total += Math.max(across, down);
		if (rule === "alternate") {
			// Every second diagonal of the whole line costs one more.
			total += Math.floor((diagonals + diagonal) / 2) - Math.floor(diagonals / 2);
			diagonals += diagonal;
		}
	}
	return total;
}

/** A grid measured on: its rule, how far a cell is in picture pixels, and what its cells are called. */
export interface RuleGrid {
	grid: Grid;
	pixels: number;
	rule: GridRule;
	/** "square", "hex", or "step" between dots. */
	cell: string;
}

/** The top shown grid with a rule other than straight, that can be measured on. */
export function ruleGrid(scene: Pick<Scene, "layers" | "scale">, units: Units): RuleGrid | null {
	for (let i = scene.layers.length - 1; i >= 0; i--) {
		const layer = scene.layers[i];
		if (layer.hidden || layer.content.kind !== "grid") continue;
		const { grid, style } = layer.content;
		if (style.rule === "straight" || grid.kind === "triangle") continue;
		const cell = gridPixels(grid, scene, units);
		if (!("pixels" in cell)) continue;
		return { grid, pixels: cell.pixels, rule: style.rule, cell: grid.kind === "hex" ? "hex" : grid.kind === "dots" ? "step" : "square" };
	}
	return null;
}

/** "6 squares", "1 hex". */
export function cellsText(count: number, cell: string): string {
	return `${count} ${count === 1 ? cell : cell === "hex" ? "hexes" : `${cell}s`}`;
}

/**
 * On a grid with a rule, the terrain a route's steps go into, as tabletop games charge
 * difficult terrain: each step costs the terrain where it lands. Leg by leg, a leg's
 * steps are spread evenly along it. In picture pixels, a step being a cell's length.
 * Nothing on a straight grid, or with no terrain.
 */
export function gridTerrain(grid: Grid, s: number, points: Point[], rule: GridRule, regions: TerrainRegion[]): TerrainPart[] {
	if (!regions.length || gridCount(grid, s, points, rule) === null) return [];
	const totals = new Map<string, number>();
	for (let i = 1; i < points.length; i++) {
		const [a, b] = [points[i - 1], points[i]];
		const steps = gridCount(grid, s, [a, b], rule) ?? 0;
		for (let k = 1; k <= steps; k++) {
			const t = k / steps;
			const terrain = terrainAt(regions, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
			const named = [...totals.keys()].find((key) => key.toLowerCase() === terrain.toLowerCase()) ?? terrain;
			totals.set(named, (totals.get(named) ?? 0) + s);
		}
	}
	return [...totals].map(([terrain, pixels]) => ({ terrain, pixels }));
}
