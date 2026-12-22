/**
 * Terrain costs: parts of a scene that slow travel down or speed it up. Terrains are
 * defined in settings, each with a cost (×2 for forest, ×0.5 for a road, or
 * impassable), and a travel mode may have its own cost for one. Area landmarks say
 * which terrain they are; a path landmark with a terrain and a width is a road. A
 * route is split by the terrain it crosses, and each part's distance is counted at
 * its cost. See DESIGN.md, "Terrain costs". Plain code, no Obsidian, so it's tested on
 * its own.
 */

import { BlockLandmark, Point } from "../scene/types";
import { insidePolygon, polygonArea } from "../view/shapes";
import { Decimals, SceneRuler, lengthText } from "./measure";
import { findByName } from "./renames";

/** How much longer a terrain takes than open ground, as a multiplier, or not crossable at all. */
export type Cost = number | "impassable";

/** A terrain as settings keep it. */
export interface TerrainDef {
	/** "Forest": how area and path landmarks name it. */
	name: string;
	/** Its cost for every travel mode without one of its own. */
	cost: Cost;
	/** A CSS color for showing it, or "" for none. */
	color: string;
	/** Travel modes' own costs, by the mode's name. */
	modes: Record<string, Cost>;
	/** Names it had before a rename: areas and paths that name one of them still find it. */
	formerNames?: string[];
}

/** The terrains a vault starts with, for the samples to work out of the box. */
export function defaultTerrains(): TerrainDef[] {
	return [
		{ name: "Road", cost: 0.5, color: "#c8a165", modes: {} },
		{ name: "Forest", cost: 2, color: "#3f7d3a", modes: { Horse: 3 } },
		{ name: "Hills", cost: 1.5, color: "#a08a5a", modes: {} },
		{ name: "Swamp", cost: 3, color: "#5b6b3a", modes: { Horse: "impassable" } },
		{ name: "Mountains", cost: 3, color: "#7a7a80", modes: { Horse: "impassable" } },
		{ name: "Water", cost: "impassable", color: "#3a6fa0", modes: { Riverboat: 1 } },
	];
}

/** A road's width in picture pixels when it doesn't give one. */
export const DEFAULT_ROAD_WIDTH = 24;

/** "×2", "×0.5", "impassable". */
export function costText(cost: Cost): string {
	return cost === "impassable" ? "impassable" : `×${Math.round(cost * 1000) / 1000}`;
}

const IMPASSABLE_WORDS = new Set(["impassable", "blocked", "blocks", "no", "none", "never", "can't", "cannot"]);

/** A cost as typed: "2", "×2", "x 0.5", "1/2", "½", "impassable". A problem when it can't be read. */
export function readCost(text: string): { cost: Cost } | { problem: string } {
	const written = text.trim().toLowerCase().replace(/^[×x*]\s*/, "").replace(/^½$/, "1/2");
	if (IMPASSABLE_WORDS.has(written)) return { cost: "impassable" };
	const fraction = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(written);
	const n = fraction ? Number(fraction[1]) / Number(fraction[2]) : /^(\d+(?:\.\d+)?|\.\d+)$/.test(written) ? Number(written) : NaN;
	if (!Number.isFinite(n)) return { problem: "should be a multiplier, such as ×2 or ×0.5, or impassable." };
	if (!(n > 0)) return { problem: "should be more than nothing. A terrain that can't be crossed is impassable." };
	return { cost: n };
}

/** A saved cost, or null when it isn't one. */
export function readSavedCost(saved: unknown): Cost | null {
	if (saved === "impassable") return "impassable";
	return typeof saved === "number" && Number.isFinite(saved) && saved > 0 ? saved : null;
}

/** A terrain's cost for a travel mode: the mode's own, else the terrain's. */
export function costFor(terrain: TerrainDef, mode: string): Cost {
	const own = Object.entries(terrain.modes).find(([name]) => name.toLowerCase() === mode.toLowerCase());
	return own ? own[1] : terrain.cost;
}

/** The terrain of that name, whatever its case, or of a name it had before a rename. */
export function findTerrain(terrains: TerrainDef[], name: string): TerrainDef | undefined {
	return findByName(terrains, name);
}

/** A part of a scene with a terrain: an area, or a road along a path. */
export type TerrainRegion =
	| { kind: "area"; terrain: string; points: Point[]; size: number; box: Box }
	| { kind: "road"; terrain: string; points: Point[]; half: number; size: number; box: Box };

interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

function boxOf(points: Point[], grow = 0): Box {
	let left = Infinity;
	let top = Infinity;
	let right = -Infinity;
	let bottom = -Infinity;
	for (const p of points) {
		left = Math.min(left, p.x);
		top = Math.min(top, p.y);
		right = Math.max(right, p.x);
		bottom = Math.max(bottom, p.y);
	}
	return { left: left - grow, top: top - grow, right: right + grow, bottom: bottom + grow };
}

const overlaps = (a: Box, b: Box): boolean => a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;

/** The landmarks that have a terrain, as regions: areas, and paths as roads of their width. Points don't count. */
export function terrainRegions(landmarks: Array<Pick<BlockLandmark, "shape" | "terrain" | "width">>): TerrainRegion[] {
	const regions: TerrainRegion[] = [];
	for (const { shape, terrain, width } of landmarks) {
		if (!terrain.trim() || shape.kind === "point") continue;
		if (shape.kind === "area") {
			regions.push({ kind: "area", terrain: terrain.trim(), points: shape.points, size: polygonArea(shape.points), box: boxOf(shape.points) });
		} else {
			const w = width ?? DEFAULT_ROAD_WIDTH;
			let length = 0;
			for (let i = 1; i < shape.points.length; i++) length += Math.hypot(shape.points[i].x - shape.points[i - 1].x, shape.points[i].y - shape.points[i - 1].y);
			regions.push({ kind: "road", terrain: terrain.trim(), points: shape.points, half: w / 2, size: length * w, box: boxOf(shape.points, w / 2) });
		}
	}
	return regions;
}

/** How far a point is from a line segment. */
function distanceToSegment(p: Point, a: Point, b: Point): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const length2 = dx * dx + dy * dy;
	const t = length2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2)) : 0;
	return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function onRoad(p: Point, road: Extract<TerrainRegion, { kind: "road" }>): boolean {
	const { points, half } = road;
	if (points.length === 1) return Math.hypot(p.x - points[0].x, p.y - points[0].y) <= half;
	for (let i = 1; i < points.length; i++) if (distanceToSegment(p, points[i - 1], points[i]) <= half) return true;
	return false;
}

function contains(region: TerrainRegion, p: Point): boolean {
	if (p.x < region.box.left || p.x > region.box.right || p.y < region.box.top || p.y > region.box.bottom) return false;
	return region.kind === "area" ? insidePolygon(p, region.points) : onRoad(p, region);
}

/**
 * The terrain at a point, or "" for open ground. A road wins over the areas it runs
 * through, as a road through a forest or a bridge over water should; otherwise the
 * smallest region wins, so a clearing in a forest is a clearing.
 */
export function terrainAt(regions: TerrainRegion[], p: Point): string {
	let best: TerrainRegion | null = null;
	for (const region of regions) {
		if (!contains(region, p)) continue;
		const better = !best || (region.kind !== best.kind ? region.kind === "road" : region.size < best.size);
		if (better) best = region;
	}
	return best?.terrain ?? "";
}

/** Where along a→b (0 to 1) the segment crosses c→d, if it does. */
function crossing(a: Point, b: Point, c: Point, d: Point): number | null {
	const rx = b.x - a.x;
	const ry = b.y - a.y;
	const sx = d.x - c.x;
	const sy = d.y - c.y;
	const denominator = rx * sy - ry * sx;
	if (Math.abs(denominator) < 1e-12) return null;
	const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / denominator;
	const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / denominator;
	return t > 0 && t < 1 && u >= 0 && u <= 1 ? t : null;
}

/** Where along a→b (0 to 1) the segment meets a circle. */
function circleCrossings(a: Point, b: Point, center: Point, r: number): number[] {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const fx = a.x - center.x;
	const fy = a.y - center.y;
	const qa = dx * dx + dy * dy;
	const qb = 2 * (fx * dx + fy * dy);
	const qc = fx * fx + fy * fy - r * r;
	const disc = qb * qb - 4 * qa * qc;
	if (!qa || disc < 0) return [];
	const root = Math.sqrt(disc);
	return [(-qb - root) / (2 * qa), (-qb + root) / (2 * qa)].filter((t) => t > 0 && t < 1);
}

/** Where along a→b (0 to 1) the segment may go into or out of a region. */
function breaks(region: TerrainRegion, a: Point, b: Point): number[] {
	const found: number[] = [];
	const add = (t: number | null): void => {
		if (t !== null) found.push(t);
	};
	const { points } = region;
	if (region.kind === "area") {
		for (let i = 0; i < points.length; i++) add(crossing(a, b, points[i], points[(i + 1) % points.length]));
		return found;
	}
	// A road is the ground within half its width of its line: a strip along each leg, and a disc at each bend.
	const r = region.half;
	for (const p of points) found.push(...circleCrossings(a, b, p, r));
	for (let i = 1; i < points.length; i++) {
		const c = points[i - 1];
		const d = points[i];
		const length = Math.hypot(d.x - c.x, d.y - c.y);
		if (!length) continue;
		const nx = (-(d.y - c.y) / length) * r;
		const ny = ((d.x - c.x) / length) * r;
		for (const side of [1, -1]) {
			add(crossing(a, b, { x: c.x + side * nx, y: c.y + side * ny }, { x: d.x + side * nx, y: d.y + side * ny }));
		}
	}
	return found;
}

/** A stretch of a route in one terrain: "" for open ground. */
export interface TerrainPart {
	terrain: string;
	pixels: number;
}

/**
 * How much of a route, in picture pixels, goes through each terrain, in the order
 * each is first met; open ground is "". Nothing when no region has a terrain.
 */
export function routeTerrain(points: Point[], regions: TerrainRegion[]): TerrainPart[] {
	if (!regions.length || points.length < 2) return [];
	const totals = new Map<string, number>();
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1];
		const b = points[i];
		const length = Math.hypot(b.x - a.x, b.y - a.y);
		if (!length) continue;
		const box = boxOf([a, b]);
		const near = regions.filter((r) => overlaps(r.box, box));
		const ts = [0, 1];
		for (const region of near) ts.push(...breaks(region, a, b));
		ts.sort((x, y) => x - y);
		for (let j = 1; j < ts.length; j++) {
			const span = ts[j] - ts[j - 1];
			if (span < 1e-9) continue;
			const mid = (ts[j] + ts[j - 1]) / 2;
			const terrain = terrainAt(near, { x: a.x + (b.x - a.x) * mid, y: a.y + (b.y - a.y) * mid });
			const key = terrain.toLowerCase();
			const named = [...totals.keys()].find((k) => k.toLowerCase() === key) ?? terrain;
			totals.set(named, (totals.get(named) ?? 0) + span * length);
		}
	}
	return [...totals].map(([terrain, pixels]) => ({ terrain, pixels }));
}

/** Whether a route goes through anything but open ground. */
export function hasTerrain(parts: TerrainPart[]): boolean {
	return parts.some((p) => p.terrain !== "" && p.pixels > 0);
}

/** What open ground is called when a mode can't cross it. */
export const OPEN_GROUND = "open ground";

/**
 * How many times longer a route takes for a travel mode than it would at its speed,
 * or the terrain that stops it. Open ground costs the mode's own ground cost, ×1
 * unless it says otherwise; a terrain not in settings counts as open ground.
 */
export function routeCost(
	parts: TerrainPart[],
	terrains: TerrainDef[],
	mode: { name: string; ground?: Cost }
): { factor: number } | { blocked: string } {
	const total = parts.reduce((sum, p) => sum + p.pixels, 0);
	if (!(total > 0)) return { factor: 1 };
	let weighted = 0;
	for (const part of parts) {
		const def = part.terrain ? findTerrain(terrains, part.terrain) : undefined;
		const cost = def ? costFor(def, mode.name) : (mode.ground ?? 1);
		if (cost === "impassable") {
			if (part.pixels > 0.5) return { blocked: def?.name ?? OPEN_GROUND };
			continue;
		}
		weighted += part.pixels * cost;
	}
	return { factor: weighted / total };
}

/**
 * "Road 12 mi · Swamp 8 mi · open ground 22 mi": how far a route goes through each
 * terrain, the longest first. A terrain not in settings says so.
 */
export function terrainText(parts: TerrainPart[], terrains: TerrainDef[], ruler: SceneRuler, decimals: Decimals): string {
	return [...parts]
		.filter((p) => p.pixels >= 0.5)
		.sort((a, b) => b.pixels - a.pixels)
		.map((p) => {
			const def = p.terrain ? findTerrain(terrains, p.terrain) : undefined;
			const name = !p.terrain ? "open ground" : def ? def.name : `${p.terrain} (not in Settings)`;
			return `${name} ${lengthText(p.pixels, ruler, decimals)}`;
		})
		.join(" · ");
}
