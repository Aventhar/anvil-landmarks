import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { Grid, Scene } from "../src/scene/types";
import { writeScene } from "../src/scene/write";
import { Units } from "../src/measure/units";
import { BUILT_IN_PRESETS, freeLayerName, presetFrom, presetLayer, presetNameTaken } from "../src/grid-presets";
import { MAX_CELLS, columnLetters, drawGrid, gridPixels, handleSize, lineUpHandles, snapToGrid, toGridFrame } from "../src/view/grid";
import { readGrid } from "../src/scene/values";
import { gridText } from "../src/scene/write";

const grid = (g: Partial<Grid>): Grid => ({ kind: "square", size: 10, unit: "", orientation: "flat", offset: { x: 0, y: 0 }, angle: 0, ...g });
const units = new Units();

const scene = (source: string): Scene => {
	const { block, problems } = readSceneBlock(source);
	expect(problems).toEqual([]);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
};

describe("gridPixels", () => {
	it("takes pixels as written", () => {
		expect(gridPixels(grid({ size: 70 }), { scale: null }, units)).toEqual({ pixels: 70 });
	});

	it("measures a length through the scene's scale, converting units", () => {
		const scale = { pixels: 40, amount: 1, unit: "ft" };
		expect(gridPixels(grid({ size: 5, unit: "ft" }), { scale }, units)).toEqual({ pixels: 200 });
		const yd = gridPixels(grid({ size: 1, unit: "yd" }), { scale }, units);
		expect("pixels" in yd && yd.pixels).toBeCloseTo(120);
	});

	it("explains a length it can't measure", () => {
		expect(gridPixels(grid({ size: 5, unit: "ft" }), { scale: null }, units)).toHaveProperty("problem");
		expect(gridPixels(grid({ size: 5, unit: "parsec" }), { scale: { pixels: 1, amount: 1, unit: "ft" } }, units)).toHaveProperty("problem");
		expect(gridPixels(grid({ size: 5, unit: "h" }), { scale: { pixels: 1, amount: 1, unit: "ft" } }, units)).toHaveProperty("problem");
	});
});

describe("drawGrid", () => {
	const picture = { width: 30, height: 20 };

	it("draws square grid lines inside the picture", () => {
		const d = drawGrid(grid({}), 10, picture, { major: null, labels: false });
		if ("problem" in d) throw new Error(d.problem);
		expect(d.lines).toBe("M0 0V20M10 0V20M20 0V20M30 0V20M0 0H30M0 10H30M0 20H30");
		expect(d.major).toBe("");
	});

	it("follows the offset, and draws every Nth line heavier", () => {
		const d = drawGrid(grid({ offset: { x: 5, y: 0 } }), 10, picture, { major: 2, labels: false });
		if ("problem" in d) throw new Error(d.problem);
		expect(d.major).toContain("M5 0V20");
		expect(d.major).toContain("M25 0V20");
		expect(d.lines).toContain("M15 0V20");
		expect(d.major).toContain("M0 0H30");
		expect(d.lines).toContain("M0 10H30");
	});

	it("writes A1 coordinates in squares, from the first whole cell", () => {
		const d = drawGrid(grid({}), 10, picture, { major: null, labels: true });
		if ("problem" in d) throw new Error(d.problem);
		expect(d.labels.map((l) => l.text).sort()).toEqual(["A1", "A2", "B1", "B2", "C1", "C2"]);
	});

	it("writes 0101 coordinates in hexes", () => {
		const d = drawGrid(grid({ kind: "hex", offset: { x: 10, y: 10 } }), 10, { width: 40, height: 40 }, { major: null, labels: true });
		if ("problem" in d) throw new Error(d.problem);
		const texts = d.labels.map((l) => l.text);
		expect(texts).toContain("0101");
		expect(texts.every((t) => /^\d{4}$/.test(t))).toBe(true);
	});

	it("draws each hex edge once", () => {
		const d = drawGrid(grid({ kind: "hex", offset: { x: 50, y: 50 } }), 20, { width: 100, height: 100 }, { major: null, labels: false });
		if ("problem" in d) throw new Error(d.problem);
		const edges = new Set<string>();
		let count = 0;
		for (const path of d.lines.split("M").filter(Boolean)) {
			const points = path.split("L").map((p) => p.split(" ").map(Number));
			for (let i = 1; i < points.length; i++) {
				const key = [points[i - 1], points[i]].map((p) => p.map((n) => Math.round(n)).join(",")).sort().join("|");
				edges.add(key);
				count++;
			}
		}
		expect(edges.size).toBe(count);
	});

	it("lays pointy hexes out in rows", () => {
		const flat = drawGrid(grid({ kind: "hex" }), 20, { width: 100, height: 100 }, { major: null, labels: true });
		const pointy = drawGrid(grid({ kind: "hex", orientation: "pointy" }), 20, { width: 100, height: 100 }, { major: null, labels: true });
		if ("problem" in flat || "problem" in pointy) throw new Error("problem");
		expect(pointy.lines).not.toBe(flat.lines);
		// Pointy hexes are a size apart across a row.
		const xs = pointy.labels.filter((l) => Math.abs(l.at.y - pointy.labels[0].at.y) < 0.01).map((l) => l.at.x).sort((a, b) => a - b);
		expect(xs[1] - xs[0]).toBeCloseTo(20);
	});

	it("refuses cells too small to draw", () => {
		const d = drawGrid(grid({}), 1, { width: 1000, height: 1000 }, { major: null, labels: false });
		expect(d).toHaveProperty("problem");
		expect(MAX_CELLS).toBeLessThan(1000 * 1000);
	});
});

describe("columnLetters", () => {
	it("counts A to Z, then AA", () => {
		expect([0, 1, 25, 26, 27, 51, 52].map(columnLetters)).toEqual(["A", "B", "Z", "AA", "AB", "AZ", "BA"]);
	});
});

describe("snapToGrid", () => {
	it("snaps to square corners and centers", () => {
		const g = grid({ offset: { x: 5, y: 5 } });
		expect(snapToGrid(g, 10, { x: 6, y: 4 })).toEqual({ x: 5, y: 5 });
		expect(snapToGrid(g, 10, { x: 9, y: 11 })).toEqual({ x: 10, y: 10 });
		expect(snapToGrid(g, 10, { x: 14, y: 14 })).toEqual({ x: 15, y: 15 });
	});

	it("snaps to hex centers and corners", () => {
		const g = grid({ kind: "hex", offset: { x: 50, y: 50 } });
		expect(snapToGrid(g, 20, { x: 51, y: 49 })).toEqual({ x: 50, y: 50 });
		// A flat hex's corner, straight to the right of its center.
		const radius = 20 / Math.sqrt(3);
		const corner = snapToGrid(g, 20, { x: 50 + radius - 1, y: 50.5 });
		expect(corner.x).toBeCloseTo(50 + radius, 1);
		expect(corner.y).toBeCloseTo(50, 1);
	});
});

describe("lineUpHandles", () => {
	it("puts the next handle a cell across, or down for flat hexes", () => {
		expect(lineUpHandles(grid({ offset: { x: 3, y: 4 } }), 10)).toEqual({ origin: { x: 3, y: 4 }, next: { x: 13, y: 4 } });
		expect(lineUpHandles(grid({ kind: "hex" }), 10).next).toEqual({ x: 0, y: 10 });
		expect(lineUpHandles(grid({ kind: "hex", orientation: "pointy" }), 10).next).toEqual({ x: 10, y: 0 });
	});
});

describe("grid layers in the block", () => {
	it("write and read back, with their style and the default view", () => {
		const source = [
			"picture: map.png",
			"scale: 40 px = 1 ft",
			"layers:",
			"  - name: Squares",
			"    grid: square 5 ft offset 3, 4",
			"    color: '#336699'",
			"    weight: 2",
			"    major: 5",
			"    labels: true",
			"    opacity: 0.4",
			"  - name: Hexes",
			"    grid: hex 70 pointy",
			"    hidden: true",
			"default:",
			"  - name: Squares",
			"    grid: square 5 ft",
		].join("\n");
		const first = scene(source);
		expect(first.layers[0].content).toEqual({
			kind: "grid",
			grid: { kind: "square", size: 5, unit: "ft", orientation: "flat", offset: { x: 3, y: 4 }, angle: 0 },
			style: { color: "#336699", weight: 2, major: 5, labels: true, rule: "straight" },
		});
		expect(first.layers[1].content).toMatchObject({ grid: { kind: "hex", size: 70, unit: "", orientation: "pointy" } });
		expect(first.defaultLayers?.map((l) => l.name)).toEqual(["Squares"]);
		const again = scene(writeScene(first));
		expect(again.layers).toEqual(first.layers);
		expect(again.defaultLayers).toEqual(first.defaultLayers);
	});
});

describe("grid presets", () => {
	it("make grid layers, and are made from them", () => {
		const hexes = BUILT_IN_PRESETS.find((p) => p.name === "Hexes, 6 miles");
		if (!hexes) throw new Error("missing");
		const layer = presetLayer(hexes, "Grid");
		expect(layer.content).toMatchObject({ kind: "grid", grid: { kind: "hex", size: 6, unit: "mi" }, style: { labels: true } });
		expect(layer.opacity).toBe(0.4);
		if (layer.content.kind === "grid") layer.content.grid.offset = { x: 10, y: 5 };
		expect(presetFrom(layer, "Mine")).toEqual({ ...hexes, name: "Mine" });
		expect(freeLayerName("Grid", [layer])).toBe("Grid 2");
		expect(presetNameTaken("hexes, 6 MILES", [])).toBe(true);
		expect(presetNameTaken("Wilds", [])).toBe(false);
		for (const p of BUILT_IN_PRESETS) expect(presetLayer(p, "x").content.kind).toBe("grid");
	});
});

describe("dot grids", () => {
	it("draw a dot at each corner, bigger ones every Nth across and down", () => {
		const d = drawGrid(grid({ kind: "dots" }), 10, { width: 20, height: 10 }, { major: 2, labels: false });
		if ("problem" in d) throw new Error(d.problem);
		expect(d.major).toBe("M0 0h0M20 0h0");
		expect(d.lines).toContain("M10 0h0");
		expect(d.lines).toContain("M0 10h0");
		expect((d.lines + d.major).match(/M/g)).toHaveLength(6);
	});

	it("snap to the nearest dot only, and label cells like squares", () => {
		const g = grid({ kind: "dots", offset: { x: 5, y: 5 } });
		expect(snapToGrid(g, 10, { x: 9, y: 11 })).toEqual({ x: 5, y: 15 });
		const d = drawGrid(g, 10, { width: 30, height: 20 }, { major: null, labels: true });
		if ("problem" in d) throw new Error(d.problem);
		expect(d.labels[0].text).toBe("A1");
		expect(lineUpHandles(g, 10).next).toEqual({ x: 15, y: 5 });
	});
});

describe("triangle grids", () => {
	const t = grid({ kind: "triangle", size: 10 });
	const h = (10 * Math.sqrt(3)) / 2;

	it("read and write as triangle, with or without an s", () => {
		const read = readGrid("triangles 1 in offset 5,5");
		expect("value" in read && read.value.kind).toBe("triangle");
		expect("value" in read && gridText(read.value)).toBe("triangle 1 in offset 5,5");
	});

	it("draw rows across and two slants, and write no coordinates", () => {
		const d = drawGrid(t, 10, { width: 40, height: 40 }, { major: null, labels: true });
		if ("problem" in d) throw new Error(d.problem);
		expect(d.lines).toContain(`M0 ${Math.round(h * 100) / 100}H40`);
		expect(d.lines).toMatch(/L/);
		expect(d.labels).toEqual([]);
		expect(d.labelNote).toBe("");
	});

	it("snap to corners and to the triangles' centers", () => {
		expect(snapToGrid(t, 10, { x: 4.9, y: h + 0.4 })).toEqual({ x: 5, y: Math.round(h * 100) / 100 });
		expect(snapToGrid(t, 10, { x: 5.2, y: h / 3 })).toEqual({ x: 5, y: Math.round((h / 3) * 100) / 100 });
	});
});

describe("turned grids", () => {
	const g = grid({ size: 10, angle: 90, offset: { x: 50, y: 50 } });

	it("read and write their angle, kept between -180 and 180", () => {
		const read = readGrid("square 5 ft offset 10,5 angle 370");
		expect("value" in read && read.value.angle).toBe(10);
		expect("value" in read && read.value.offset).toEqual({ x: 10, y: 5 });
		expect("value" in read && gridText(read.value)).toBe("square 5 ft offset 10,5 angle 10");
		const alias = readGrid("hex 70 pointy turned -15°");
		expect("value" in alias && [alias.value.angle, alias.value.orientation]).toEqual([-15, "pointy"]);
	});

	it("draw unturned and turn the whole drawing about the offset", () => {
		const d = drawGrid(g, 10, { width: 100, height: 100 }, { major: null, labels: false });
		if ("problem" in d) throw new Error(d.problem);
		expect(d.transform).toBe("rotate(90 50 50)");
		const flat = drawGrid(grid({ size: 10 }), 10, { width: 100, height: 100 }, { major: null, labels: false });
		expect("transform" in flat && flat.transform).toBe("");
	});

	it("snap in their own frame", () => {
		const turned = grid({ size: 10, angle: 45 });
		const snapped = snapToGrid(turned, 10, { x: 7.3, y: 6.9 });
		// (10, 0) turned 45° clockwise about the origin.
		expect(snapped.x).toBeCloseTo(7.07, 1);
		expect(snapped.y).toBeCloseTo(7.07, 1);
	});

	it("put the next-cell handle along the turned axis, and size from it", () => {
		const { next } = lineUpHandles(g, 10);
		expect(next.x).toBeCloseTo(50);
		expect(next.y).toBeCloseTo(60);
		expect(handleSize(g, { x: 50, y: 72 })).toBeCloseTo(22);
		expect(toGridFrame(g, { x: 50, y: 60 }).x).toBeCloseTo(60);
	});
});

describe("hexes and triangles as dots", () => {
	it("read and write dots after the size, either side of which way hexes point", () => {
		expect(readGrid("hex 1 mi flat dots")).toEqual({ value: grid({ kind: "hex", size: 1, unit: "mi", dots: true }) });
		expect(readGrid("hex 70 dots pointy")).toEqual({ value: grid({ kind: "hex", size: 70, orientation: "pointy", dots: true }) });
		expect(readGrid("triangle 5 mm dots offset 3,4")).toEqual({ value: grid({ kind: "triangle", size: 5, unit: "mm", dots: true, offset: { x: 3, y: 4 } }) });
		expect(gridText(grid({ kind: "hex", size: 1, unit: "mi", dots: true, angle: 10 }))).toBe("hex 1 mi flat dots angle 10");
		expect(gridText(grid({ kind: "triangle", size: 5, unit: "mm", dots: true }))).toBe("triangle 5 mm dots");
	});

	it("make squares as dots dot paper", () => {
		expect(readGrid("square 5 mm dots")).toEqual({ value: grid({ kind: "dots", size: 5, unit: "mm" }) });
		expect(gridText(grid({ kind: "dots", size: 5, dots: true }))).toBe("dots 5");
	});

	it("draw a dot at each triangle's corner, and bigger ones where heavier lines would cross", () => {
		const d = drawGrid(grid({ kind: "triangle", dots: true }), 10, { width: 20, height: 10 }, { major: 2, labels: false });
		if ("problem" in d) throw new Error(d.problem);
		const dots = [...d.lines.matchAll(/M([\d.]+) ([\d.]+)h0/g), ...d.major.matchAll(/M([\d.]+) ([\d.]+)h0/g)].map((m) => `${m[1]},${m[2]}`);
		// Row 0 at 0, 10, 20; row 1, a triangle's height down, half a side across.
		expect(dots.sort()).toEqual(["0,0", "10,0", "15,8.66", "20,0", "5,8.66"].sort());
		expect(d.major).toContain("M0 0h0");
		expect(d.major).toContain("M20 0h0");
		expect(d.lines).not.toContain("L");
	});

	it("draw each hex corner once, though three hexes share it", () => {
		const d = drawGrid(grid({ kind: "hex", dots: true }), 10, { width: 60, height: 60 }, { major: null, labels: false });
		if ("problem" in d) throw new Error(d.problem);
		const dots = d.lines.match(/M[\d.]+ [\d.]+h0/g) ?? [];
		expect(dots.length).toBeGreaterThan(10);
		expect(new Set(dots).size).toBe(dots.length);
		expect(d.lines).not.toContain("L");
	});

	it("come in a built-in preset, isometric dot paper", () => {
		const p = BUILT_IN_PRESETS.find((b) => b.grid === "triangle 5 mm dots");
		expect(p?.name).toBe("Isometric dot paper, 5 mm");
		const layer = presetLayer(p!, "Grid");
		expect(layer.content).toMatchObject({ kind: "grid", grid: { kind: "triangle", dots: true } });
	});
});
