import { describe, expect, it } from "vitest";
import {
	TerrainDef,
	costFor,
	costText,
	defaultTerrains,
	readCost,
	routeCost,
	routeTerrain,
	terrainAt,
	terrainRegions,
	terrainText,
} from "../src/measure/terrain";
import { defaultTravelModes, travelText, travelTimes } from "../src/measure/travel";
import { Units } from "../src/measure/units";
import { sceneRuler } from "../src/measure/measure";
import { BlockLandmark, Grid, Point } from "../src/scene/types";
import { gridTerrain } from "../src/measure/grid-rules";
import { readTerrain, readTravelMode, migrateData } from "../src/settings";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";

const square = (x: number, y: number, size: number): Point[] => [
	{ x, y },
	{ x: x + size, y },
	{ x: x + size, y: y + size },
	{ x, y: y + size },
];

const area = (points: Point[], terrain: string): Pick<BlockLandmark, "shape" | "terrain" | "width"> => ({ shape: { kind: "area", points }, terrain, width: null });
const road = (points: Point[], terrain: string, width: number | null): Pick<BlockLandmark, "shape" | "terrain" | "width"> => ({
	shape: { kind: "path", points },
	terrain,
	width,
});

const terrains: TerrainDef[] = [
	{ name: "Forest", cost: 2, color: "", modes: { Horse: 3 } },
	{ name: "Clearing", cost: 1, color: "", modes: {} },
	{ name: "Road", cost: 0.5, color: "", modes: {} },
	{ name: "Water", cost: "impassable", color: "", modes: { Riverboat: 1 } },
];

const near = (parts: Array<{ terrain: string; pixels: number }>): Record<string, number> =>
	Object.fromEntries(parts.map((p) => [p.terrain, Math.round(p.pixels * 1000) / 1000]));

describe("terrain costs", () => {
	it("reads costs as people write them", () => {
		expect(readCost("2")).toEqual({ cost: 2 });
		expect(readCost("×1.5")).toEqual({ cost: 1.5 });
		expect(readCost("x 0.5")).toEqual({ cost: 0.5 });
		expect(readCost("1/2")).toEqual({ cost: 0.5 });
		expect(readCost("½")).toEqual({ cost: 0.5 });
		expect(readCost("Impassable")).toEqual({ cost: "impassable" });
		expect(readCost("0")).toHaveProperty("problem");
		expect(readCost("fast")).toHaveProperty("problem");
		expect(costText(0.5)).toBe("×0.5");
		expect(costText("impassable")).toBe("impassable");
	});

	it("gives a mode its own cost, whatever its case, else the terrain's", () => {
		expect(costFor(terrains[0], "horse")).toBe(3);
		expect(costFor(terrains[0], "On foot")).toBe(2);
		expect(costFor(terrains[3], "Riverboat")).toBe(1);
	});

	it("splits a route by the areas it crosses", () => {
		const regions = terrainRegions([area(square(100, -50, 100), "Forest")]);
		expect(near(routeTerrain([{ x: 0, y: 0 }, { x: 300, y: 0 }], regions))).toEqual({ "": 200, Forest: 100 });
	});

	it("lets the smallest overlapping area win, so a clearing in a forest is a clearing", () => {
		const regions = terrainRegions([area(square(0, -100, 400), "Forest"), area(square(150, -50, 100), "Clearing")]);
		expect(terrainAt(regions, { x: 200, y: 0 })).toBe("Clearing");
		expect(terrainAt(regions, { x: 50, y: 0 })).toBe("Forest");
		expect(near(routeTerrain([{ x: 0, y: 0 }, { x: 400, y: 0 }], regions))).toEqual({ Forest: 300, Clearing: 100 });
	});

	it("counts a road by its width, over the areas it runs through", () => {
		const regions = terrainRegions([area(square(0, -100, 400), "Water"), road([{ x: 200, y: -200 }, { x: 200, y: 200 }], "Road", 40)]);
		// A bridge: across the water, 40 px of it is road.
		expect(near(routeTerrain([{ x: 0, y: 0 }, { x: 400, y: 0 }], regions))).toEqual({ Water: 360, Road: 40 });
		// Along the road, all of it is road, past the water too.
		expect(near(routeTerrain([{ x: 200, y: -150 }, { x: 200, y: 150 }], regions))).toEqual({ Road: 300 });
		// Rounded at its ends: a route past the end, within half its width, is still on it.
		expect(terrainAt(regions, { x: 210, y: -215 })).toBe("Road");
		expect(terrainAt(regions, { x: 220, y: -220 })).toBe("");
	});

	it("goes the usual road width when a road gives none", () => {
		const regions = terrainRegions([road([{ x: 0, y: 0 }, { x: 100, y: 0 }], "Road", null)]);
		expect(terrainAt(regions, { x: 50, y: 11 })).toBe("Road");
		expect(terrainAt(regions, { x: 50, y: 13 })).toBe("");
	});

	it("leaves points and landmarks without a terrain out", () => {
		expect(terrainRegions([{ shape: { kind: "point", at: { x: 0, y: 0 } }, terrain: "Forest", width: null }, area(square(0, 0, 10), "")])).toEqual([]);
		expect(routeTerrain([{ x: 0, y: 0 }, { x: 10, y: 0 }], [])).toEqual([]);
	});

	it("weighs a route's cost, or names what stops it", () => {
		const parts = [
			{ terrain: "", pixels: 100 },
			{ terrain: "Forest", pixels: 100 },
		];
		expect(routeCost(parts, terrains, { name: "On foot" })).toEqual({ factor: 1.5 });
		expect(routeCost(parts, terrains, { name: "Horse" })).toEqual({ factor: 2 });
		expect(routeCost([{ terrain: "water", pixels: 5 }], terrains, { name: "On foot" })).toEqual({ blocked: "Water" });
		expect(routeCost([{ terrain: "Water", pixels: 5 }], terrains, { name: "Riverboat" })).toEqual({ factor: 1 });
		// Open ground at a mode's own cost: a boat that keeps to water.
		expect(routeCost(parts, terrains, { name: "Riverboat", ground: "impassable" })).toEqual({ blocked: "open ground" });
		expect(routeCost([{ terrain: "Water", pixels: 5 }], terrains, { name: "Riverboat", ground: "impassable" })).toEqual({ factor: 1 });
		expect(routeCost(parts, terrains, { name: "Cart", ground: 2 })).toEqual({ factor: 2 });
		// A terrain not in settings counts as open ground.
		expect(routeCost([{ terrain: "Bog", pixels: 5 }], terrains, { name: "On foot" })).toEqual({ factor: 1 });
	});

	it("says how far a route goes through each terrain", () => {
		const ruler = sceneRuler({ scale: { pixels: 100, amount: 1, unit: "mi" }, units: "" }, new Units());
		const parts = [
			{ terrain: "", pixels: 100 },
			{ terrain: "forest", pixels: 300 },
			{ terrain: "Bog", pixels: 50 },
		];
		expect(terrainText(parts, terrains, ruler, "auto")).toBe("Forest 3 mi · open ground 1 mi · Bog (not in Settings) 0.5 mi");
	});
});

describe("terrain on a grid", () => {
	const grid: Grid = { kind: "square", size: 10, unit: "", orientation: "flat", offset: { x: 0, y: 0 }, angle: 0 };

	it("charges each step the terrain it goes into", () => {
		const regions = terrainRegions([area(square(50, 0, 50), "Forest")]);
		// Ten steps along the row, landing at 15, 25 ... 105: five of them in the forest.
		expect(near(gridTerrain(grid, 10, [{ x: 5, y: 5 }, { x: 105, y: 5 }], "steps", regions))).toEqual({ "": 50, Forest: 50 });
	});

	it("leaves a straight grid, or no terrain, to the route", () => {
		const regions = terrainRegions([area(square(50, -50, 50), "Forest")]);
		expect(gridTerrain(grid, 10, [{ x: 5, y: 5 }, { x: 105, y: 5 }], "straight", regions)).toEqual([]);
		expect(gridTerrain(grid, 10, [{ x: 5, y: 5 }, { x: 105, y: 5 }], "steps", [])).toEqual([]);
	});
});

describe("travel times through terrain", () => {
	const settings = { units: new Units(), timeUnits: [], modes: defaultTravelModes(), terrains };
	const scene = { scale: { pixels: 100, amount: 1, unit: "mi" }, units: "mi", travel: ["On foot", "Horse", "Riverboat"] };

	it("counts each stretch at its cost for each mode", () => {
		// 24 mi: half open, half forest (×2, a horse's ×3). On foot at 3 mph: 12 + 24 = 36 mi, 12 h,
		// which is 1 day 4 h of 8-hour days. Horse at 30 mi a day: 12 + 36 = 48 mi, 1.6 days.
		const parts = [
			{ terrain: "", pixels: 1200 },
			{ terrain: "Forest", pixels: 1200 },
		];
		const list = travelTimes(2400, scene, settings, parts);
		expect(list[0]).toMatchObject({ name: "On foot", time: "1 day 4 h" });
		expect(list[1]).toMatchObject({ name: "Horse", time: "1 day 5 h" });
	});

	it("says which mode can't cross what", () => {
		const list = travelTimes(500, scene, settings, [{ terrain: "Water", pixels: 500 }]);
		expect(list[0]).toEqual({ name: "On foot", icon: "🚶", blocked: "Water" });
		expect(list[2]).toMatchObject({ name: "Riverboat" });
		expect(list[2]).toHaveProperty("time");
		expect(travelText(list)).toMatch(/^On foot can't cross Water · Horse can't cross Water · Riverboat /);
	});
});

describe("terrain in blocks and settings", () => {
	it("reads and writes an area's terrain and a road's width", () => {
		const source = [
			"picture: map.png",
			"landmarks:",
			"  - area: 0,0 10,0 10,10",
			"    terrain: Forest",
			"  - path: 0,0 50,0",
			"    terrain: Road",
			"    width: 30",
			"  - at: 5,5",
			"    terrain: Forest",
		].join("\n");
		const read = readSceneBlock(source);
		const scene = read.block;
		if (scene?.kind !== "scene") throw new Error("no scene");
		expect(scene.landmarks.map((l) => [l.terrain, l.width])).toEqual([
			["Forest", null],
			["Road", 30],
			["", null],
		]);
		expect(read.problems.some((p) => p.where.includes("item 3, terrain"))).toBe(true);
		const written = writeScene(scene);
		expect(written).toContain("    terrain: Forest");
		expect(written).toContain("    width: 30");
	});

	it("keeps saved terrains, and starts a vault with some", () => {
		expect(migrateData({}).terrains).toEqual(defaultTerrains());
		expect(migrateData({ terrains: [] }).terrains).toEqual([]);
		expect(readTerrain({ name: "Bog", cost: 4, modes: { Horse: "impassable", Cart: -1 } })).toEqual({ name: "Bog", cost: 4, color: "", modes: { Horse: "impassable" } });
		expect(readTerrain({ name: "Bog" })).toBeNull();
		expect(readTravelMode({ name: "Boat", speed: "5 knots", ground: "impassable" })).toMatchObject({ ground: "impassable" });
		expect(readTravelMode({ name: "Walk", speed: "3 mph", ground: 1 })).not.toHaveProperty("ground");
	});
});
