import { describe, expect, it } from "vitest";
import { cellsText, gridCount, ruleGrid } from "../src/measure/grid-rules";
import { Units } from "../src/measure/units";
import { readSceneBlock } from "../src/scene/read";
import { Grid, Scene } from "../src/scene/types";
import { writeScene } from "../src/scene/write";
import { cellAt, hexSteps } from "../src/view/grid";

const grid = (g: Partial<Grid>): Grid => ({ kind: "square", size: 10, unit: "", orientation: "flat", offset: { x: 0, y: 0 }, angle: 0, ...g });
const at = (col: number, row: number) => ({ x: col * 10 + 5, y: row * 10 + 5 });

const scene = (source: string): Scene => {
	const { block, problems } = readSceneBlock(source);
	expect(problems).toEqual([]);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
};

describe("counting cells on a square grid", () => {
	const g = grid({});

	it("leaves a straight grid to the crow", () => {
		expect(gridCount(g, 10, [at(0, 0), at(3, 4)], "straight")).toBeNull();
	});

	it("counts a diagonal as one step", () => {
		expect(gridCount(g, 10, [at(0, 0), at(3, 4)], "steps")).toBe(4);
		expect(gridCount(g, 10, [at(0, 0), at(5, 0)], "steps")).toBe(5);
	});

	it("alternates diagonals one and two, across the whole path", () => {
		expect(gridCount(g, 10, [at(0, 0), at(1, 1)], "alternate")).toBe(1);
		expect(gridCount(g, 10, [at(0, 0), at(2, 2)], "alternate")).toBe(3);
		expect(gridCount(g, 10, [at(0, 0), at(3, 3)], "alternate")).toBe(4);
		// Two legs of one diagonal each: the second costs two.
		expect(gridCount(g, 10, [at(0, 0), at(1, 1), at(2, 2)], "alternate")).toBe(3);
		expect(gridCount(g, 10, [at(0, 0), at(4, 1)], "alternate")).toBe(4);
	});

	it("counts on a turned grid in its own frame", () => {
		const turned = grid({ angle: 90 });
		// Turned a quarter: the picture's x is the grid's y.
		expect(cellAt(turned, 10, { x: -5, y: 25 })).toEqual({ col: 2, row: 0 });
	});
});

describe("counting hexes", () => {
	it("steps hex by hex, flat or pointy", () => {
		for (const orientation of ["flat", "pointy"] as const) {
			const g = grid({ kind: "hex", orientation });
			expect(hexSteps(g, { col: 0, row: 0 }, { col: 0, row: 3 })).toBe(3);
			expect(hexSteps(g, { col: 0, row: 0 }, { col: 3, row: 0 })).toBe(3);
			expect(hexSteps(g, { col: 0, row: 0 }, { col: 0, row: 0 })).toBe(0);
		}
		const flat = grid({ kind: "hex", orientation: "flat" });
		// Odd columns sit half a hex down, so (1, -1) and (1, 0) are both neighbors of (0, 0); (1, 1) isn't.
		expect(hexSteps(flat, { col: 0, row: 0 }, { col: 1, row: 0 })).toBe(1);
		expect(hexSteps(flat, { col: 0, row: 0 }, { col: 1, row: -1 })).toBe(1);
		expect(hexSteps(flat, { col: 0, row: 0 }, { col: 1, row: 1 })).toBe(2);
		expect(hexSteps(flat, { col: 0, row: 0 }, { col: 2, row: 1 })).toBe(2);
	});

	it("finds the hex a point is in, and counts a line across them", () => {
		const g = grid({ kind: "hex", size: 20, orientation: "pointy", offset: { x: 100, y: 100 } });
		expect(cellAt(g, 20, { x: 101, y: 99 })).toEqual({ col: 0, row: 0 });
		expect(gridCount(g, 20, [{ x: 100, y: 100 }, { x: 160, y: 100 }], "steps")).toBe(3);
	});
});

describe("grid rules in the block", () => {
	it("read, write and pick the top shown grid that has one", () => {
		const s = scene(
			[
				"picture: p.png",
				"scale: 10 px = 5 ft",
				"layers:",
				"  - name: Squares",
				"    grid: square 5 ft",
				"    rule: 5-10-5",
				"  - name: Hexes",
				"    grid: hex 10",
				"    rule: steps",
				"    hidden: true",
			].join("\n")
		);
		const layer = s.layers[0];
		expect(layer.content.kind === "grid" && layer.content.style.rule).toBe("alternate");
		expect(writeScene(s)).toContain("    rule: alternate\n");
		const picked = ruleGrid(s, new Units());
		expect(picked && [picked.rule, picked.pixels, picked.cell]).toEqual(["alternate", 10, "square"]);
		expect(cellsText(1, "hex")).toBe("1 hex");
		expect(cellsText(3, "hex")).toBe("3 hexes");
	});

	it("warns of a rule it doesn't know, measuring straight", () => {
		const { block, problems } = readSceneBlock("picture: p.png\nlayers:\n  - name: G\n    grid: square 10\n    rule: sideways");
		expect(problems[0]?.message).toMatch(/straight, steps or alternate/);
		expect(block?.kind === "scene" && block.layers[0].content.kind === "grid" && block.layers[0].content.style.rule).toBe("straight");
	});
});
