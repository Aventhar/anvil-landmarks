import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { Scene, SceneWindow } from "../src/scene/types";
import { readCalibration, readGrid, readIcon, readPoint, readPoints, readScale, readSize } from "../src/scene/values";

const value = <T>(read: { value: T } | { problem: string }): T => {
	if ("problem" in read) throw new Error(read.problem);
	return read.value;
};
const problem = (read: { value: unknown } | { problem: string }): string => ("problem" in read ? read.problem : "");

// DESIGN.md's example, as written there.
const SALTMARSH = `picture: Saltmarsh.webp
size: 4096 x 3072
scale: 70 px = 5 ft
grid: square 70
units: mi
travel: [On foot, Horse, Riverboat]
layers:
  - name: GM notes
    image: Saltmarsh GM.webp
    opacity: 0.6
    hidden: true
  - name: Patrols
    drawing: Saltmarsh patrols.svg
landmarks:
  - at: 1240, 860
    label: The Drowned Bell
    link: "[[Drowned Bell]]"
    icon: lucide:anchor
  - area: 300,200 900,200 900,640 300,640
    label: Old Town
    layer: GM notes
views:
  Player: [Patrols]
  GM: [GM notes, Patrols]
`;

describe("values", () => {
	it("reads points however they're spaced", () => {
		expect(value(readPoint("1240, 860"))).toEqual({ x: 1240, y: 860 });
		expect(value(readPoint("1240 860"))).toEqual({ x: 1240, y: 860 });
		expect(value(readPoint([12.5, -3]))).toEqual({ x: 12.5, y: -3 });
		expect(problem(readPoint("1240"))).toMatch(/two numbers/);
		expect(problem(readPoint("a, b"))).toMatch(/two numbers/);
	});

	it("pairs numbers into points, as text or a list", () => {
		const square = [
			{ x: 300, y: 200 },
			{ x: 900, y: 200 },
			{ x: 900, y: 640 },
		];
		expect(value(readPoints("300,200 900,200 900,640", 3))).toEqual(square);
		expect(value(readPoints("300, 200, 900, 200, 900, 640", 3))).toEqual(square);
		expect(value(readPoints(["300,200", [900, 200], "900 640"], 3))).toEqual(square);
		expect(problem(readPoints("300,200 900,200", 3))).toMatch(/at least 3/);
		expect(problem(readPoints("300,200 900", 2))).toMatch(/pairs/);
	});

	it("reads sizes", () => {
		expect(value(readSize("4096 x 3072"))).toEqual({ width: 4096, height: 3072 });
		expect(value(readSize("4096×3072"))).toEqual({ width: 4096, height: 3072 });
		expect(value(readSize([800, 600]))).toEqual({ width: 800, height: 600 });
		expect(problem(readSize("0 x 10"))).toMatch(/width and a height/);
	});

	it("reads scales in any unit, custom ones included", () => {
		expect(value(readScale("70 px = 5 ft"))).toEqual({ pixels: 70, amount: 5, unit: "ft" });
		expect(value(readScale("412px=10 µm"))).toEqual({ pixels: 412, amount: 10, unit: "µm" });
		expect(value(readScale("100 px = 1 day's march"))).toEqual({ pixels: 100, amount: 1, unit: "day's march" });
		expect(problem(readScale("70 = 5 ft"))).toMatch(/pixels/);
		expect(problem(readScale("70 px = 5"))).toMatch(/pixels/);
	});

	it("reads a calibration line and its real length", () => {
		expect(value(readCalibration("120,40 820,40 = 200 m"))).toEqual({
			from: { x: 120, y: 40 },
			to: { x: 820, y: 40 },
			amount: 200,
			unit: "m",
		});
		expect(problem(readCalibration("120,40 120,40 = 200 m"))).toMatch(/no length/);
		expect(problem(readCalibration("120,40 = 200 m"))).toMatch(/two ends/);
	});

	it("reads square and hex grids, with an offset", () => {
		expect(value(readGrid("square 70"))).toEqual({ kind: "square", size: 70, unit: "", orientation: "flat", offset: { x: 0, y: 0 }, angle: 0 });
		expect(value(readGrid("Hex 52.5 offset 10,5"))).toEqual({ kind: "hex", size: 52.5, unit: "", orientation: "flat", offset: { x: 10, y: 5 }, angle: 0 });
		expect(value(readGrid("square 70 px"))).toMatchObject({ size: 70, unit: "" });
		expect(value(readGrid("square 5 ft"))).toMatchObject({ size: 5, unit: "ft" });
		expect(value(readGrid("hex 1 nautical mile pointy offset 3,4"))).toEqual({
			kind: "hex",
			size: 1,
			unit: "nautical mile",
			orientation: "pointy",
			offset: { x: 3, y: 4 },
			angle: 0,
		});
		expect(problem(readGrid("circle 70"))).toMatch(/square, hex, triangle or dots/);
		expect(readGrid("dot 5 mm")).toEqual({ value: { kind: "dots", size: 5, unit: "mm", orientation: "flat", offset: { x: 0, y: 0 }, angle: 0 } });
		expect(problem(readGrid("hex 70 offset here"))).toMatch(/offset/);
	});

	it("reads every kind of icon", () => {
		expect(value(readIcon("lucide:anchor"))).toEqual({ kind: "lucide", name: "anchor" });
		expect(value(readIcon("lucide-anchor"))).toEqual({ kind: "lucide", name: "anchor" });
		expect(value(readIcon("castle"))).toEqual({ kind: "lucide", name: "castle" });
		expect(value(readIcon("image:Icons/tower.png"))).toEqual({ kind: "image", path: "Icons/tower.png" });
		expect(value(readIcon("image:Anvil/Raster/coin.GIF"))).toEqual({ kind: "image", path: "Anvil/Raster/coin.GIF" });
		expect(value(readIcon("svg:Icons/tower.svg"))).toEqual({ kind: "image", path: "Icons/tower.svg" });
		expect(problem(readIcon("image:"))).toMatch(/no file after image:/);
		expect(problem(readIcon("image:Clips/fire.webm"))).toMatch(/isn't a picture/);
		expect(problem(readIcon("image:Icons/tower.jxl"))).toMatch(/isn't a picture/);
		expect(value(readIcon("emoji:🔥"))).toEqual({ kind: "emoji", char: "🔥" });
		expect(value(readIcon("🔥"))).toEqual({ kind: "emoji", char: "🔥" });
		expect(value(readIcon("glyph:Pathfinder Icons:"))).toEqual({ kind: "glyph", font: "Pathfinder Icons", char: "" });
		expect(value(readIcon("glyph:Inter::"))).toEqual({ kind: "glyph", font: "Inter", char: ":" });
		expect(problem(readIcon("glyph:Inter"))).toMatch(/font, a colon/);
		expect(problem(readIcon("a picture of a tower"))).toMatch(/lucide:/);
	});
});

describe("a scene block", () => {
	it("reads DESIGN.md's example with no problems", () => {
		const { block, problems } = readSceneBlock(SALTMARSH);
		expect(problems).toEqual([]);
		const scene = block as Scene;
		expect(scene.kind).toBe("scene");
		expect(scene.format).toBe(1);
		expect(scene.picture).toBe("Saltmarsh.webp");
		expect(scene.size).toEqual({ width: 4096, height: 3072 });
		// The scene's grid becomes a grid layer on top.
		expect(scene.layers[scene.layers.length - 1]).toMatchObject({ name: "Grid", content: { kind: "grid", grid: { kind: "square", size: 70 } } });
		// It showed in every view, so every view now names it.
		for (const names of Object.values(scene.views)) expect(names).toContain("Grid");
		expect(scene.travel).toEqual(["On foot", "Horse", "Riverboat"]);
		expect(scene.layers.map((l) => [l.name, l.content.kind, l.opacity, l.hidden])).toEqual([
			["GM notes", "image", 0.6, true],
			["Patrols", "drawing", 1, false],
			["Grid", "grid", 1, false],
		]);
		expect(scene.landmarks[0]).toEqual({
			shape: { kind: "point", at: { x: 1240, y: 860 } },
			label: "The Drowned Bell",
			aliases: [],
			link: "[[Drowned Bell]]",
			icon: { kind: "lucide", name: "anchor" },
			layer: "",
			id: "",
			zoom: null,
			color: "",
			size: null,
			status: null,
			number: "",
			terrain: "",
			width: null,
		});
		expect(scene.landmarks[1].shape.kind).toBe("area");
		expect(scene.landmarks[1].layer).toBe("GM notes");
		expect(scene.views).toEqual({ Player: ["Patrols", "Grid"], GM: ["GM notes", "Patrols", "Grid"] });
	});

	it("needs only a picture", () => {
		const { block, problems } = readSceneBlock("picture: Plan.png");
		expect(problems).toEqual([]);
		expect(block).toMatchObject({ kind: "scene", picture: "Plan.png", size: null, scale: null, layers: [], landmarks: [] });
	});

	it("can't be shown without a picture, and says what to add", () => {
		const { block, problems } = readSceneBlock("size: 100 x 100");
		expect(block).toBeNull();
		expect(problems).toEqual([expect.objectContaining({ severity: "error", where: "picture" })]);
		expect(readSceneBlock("").problems[0].message).toMatch(/empty/);
		expect(readSceneBlock("- a\n- b").problems[0].message).toMatch(/settings, one per line/);
	});

	it("says where YAML it can't read goes wrong, without throwing", () => {
		const { block, problems } = readSceneBlock("picture: [unclosed");
		expect(block).toBeNull();
		expect(problems[0].message).toMatch(/can't be read as settings/);
	});

	it("refuses a format from a newer version", () => {
		const { block, problems } = readSceneBlock("format: 2\npicture: a.png");
		expect(block).toBeNull();
		expect(problems[0].message).toMatch(/newer version/);
	});

	it("shows what it can, skipping bad landmarks and saying why", () => {
		const { block, problems } = readSceneBlock(`picture: a.png
landmarks:
  - at: 10, 20
    label: Good
  - label: Nowhere
  - at: ten, twenty
  - at: 1, 2
    area: 1,2 3,4 5,6
  - path: 1,1 9,9
    label: Road
`);
		const scene = block as Scene;
		expect(scene.landmarks.map((l) => l.label)).toEqual(["Good", "Road"]);
		expect(problems.map((p) => p.where)).toEqual(["landmarks, item 2", "landmarks, item 3, at", "landmarks, item 4"]);
		expect(problems.every((p) => p.severity === "warning")).toBe(true);
	});

	it("warns about settings it doesn't know, rather than failing", () => {
		const { block, problems } = readSceneBlock("picture: a.png\nzooom: 2\nlandmarks:\n  - at: 1, 2\n    colour: red");
		expect(block).not.toBeNull();
		expect(problems.map((p) => p.where)).toEqual(["zooom", "landmarks, item 1, colour"]);
	});

	it("reads and writes a landmark's own pin shape", () => {
		const { block, problems } = readSceneBlock(
			["picture: Map.png", "landmarks:", "  - at: 10, 10", "    pin-shape: Diamond", "  - at: 20, 20", "    pin-shape: triangle down", "  - at: 30, 30", "    pin-shape: star", "  - at: 40, 40"].join("\n")
		);
		if (block?.kind !== "scene") throw new Error("no scene");
		expect(block.landmarks.map((l) => l.pinShape)).toEqual(["diamond", "triangle-down", undefined, undefined]);
		expect(problems.map((p) => p.message)).toEqual([expect.stringContaining("should be round, teardrop, square, diamond, triangle or triangle-down.")]);
		const written = writeScene(block);
		expect(written).toContain("    pin-shape: diamond\n");
		expect(written).toContain("    pin-shape: triangle-down\n");
		const again = readSceneBlock(written).block;
		expect(again?.kind === "scene" && again.landmarks.map((l) => l.pinShape)).toEqual(["diamond", "triangle-down", undefined, undefined]);
	});

	it("reads and writes a landmark's own icon color", () => {
		const { block, problems } = readSceneBlock(["picture: Map.png", "landmarks:", "  - at: 10, 10", "    icon-color: gold", "  - at: 20, 20", "    icon-color: \"#zz\"", "  - at: 30, 30"].join("\n"));
		if (block?.kind !== "scene") throw new Error("no scene");
		expect(block.landmarks.map((l) => l.iconColor)).toEqual(["gold", undefined, undefined]);
		expect(problems.map((p) => p.where)).toEqual(["landmarks, item 2, icon-color"]);
		const written = writeScene(block);
		expect(written).toContain("    icon-color: gold\n");
		const again = readSceneBlock(written).block;
		expect(again?.kind === "scene" && again.landmarks.map((l) => l.iconColor)).toEqual(["gold", undefined, undefined]);
	});

	it("reads and writes a landmark's own pin background", () => {
		const { block } = readSceneBlock(["picture: Map.png", "landmarks:", "  - at: 10, 10", "    pin-background: \"#1e1e1e\"", "    icon-color: gold"].join("\n"));
		if (block?.kind !== "scene") throw new Error("no scene");
		expect(block.landmarks[0]).toMatchObject({ pinBackground: "#1e1e1e", iconColor: "gold" });
		expect(writeScene(block)).toContain('    pin-background: "#1e1e1e"\n    icon-color: gold\n');
	});

	it("reads and writes a landmark's own pin size", () => {
		const { block, problems } = readSceneBlock(
			["picture: Map.png", "landmarks:", "  - at: 10, 10", "    size: Large", "  - at: 20, 20", "    size: s", "  - at: 30, 30", "    size: huge"].join("\n")
		);
		if (block?.kind !== "scene") throw new Error("no scene");
		expect(block.landmarks.map((l) => l.size)).toEqual(["large", "small", null]);
		expect(problems.map((p) => p.message)).toEqual([expect.stringContaining("should be small, medium or large.")]);
		expect(writeScene(block)).toContain("    size: large\n");
		const again = readSceneBlock(writeScene(block)).block;
		expect(again?.kind === "scene" && again.landmarks.map((l) => l.size)).toEqual(["large", "small", null]);
	});

	it("reads and writes a landmark's own label settings", () => {
		const { block, problems } = readSceneBlock(
			[
				"picture: Map.png",
				"landmarks:",
				"  - at: 10, 10",
				"    label: Keep",
				"    label-shown: on click",
				"    label-position: top left",
				"    label-color: white",
				"    label-background: none",
				"    label-font: Georgia",
				"    label-size: 16px",
				"  - at: 20, 20",
				"    label: Plain",
				"  - at: 30, 30",
				"    label: Odd",
				"    label-position: sideways",
			].join("\n")
		);
		if (block?.kind !== "scene") throw new Error("no scene");
		expect(block.landmarks[0].labelLook).toEqual({
			labels: "clicked",
			labelPosition: "top-left",
			labelColor: "white",
			labelBackground: "none",
			labelFont: "Georgia",
			labelSize: 16,
		});
		expect(block.landmarks[1].labelLook).toBeUndefined();
		expect(block.landmarks[2].labelLook).toBeUndefined();
		expect(problems.map((p) => p.where)).toEqual(["landmarks, item 3, label-position"]);
		const written = writeScene(block);
		expect(written).toContain("    label-shown: clicked\n    label-position: top-left\n");
		expect(written).toContain("    label-size: 16\n");
		const again = readSceneBlock(written).block;
		expect(again?.kind === "scene" && again.landmarks[0].labelLook).toEqual(block.landmarks[0].labelLook);
	});

	it("ignores a bad optional value, keeping the rest", () => {
		const { block, problems } = readSceneBlock("picture: a.png\nscale: five feet\ngrid: square 70\nview-size: tall");
		const scene = block as Scene;
		expect(scene.scale).toBeNull();
		expect(scene.layers[0].content).toMatchObject({ kind: "grid", grid: { size: 70 } });
		expect(scene.viewSize).toBeNull();
		expect(problems.map((p) => p.where)).toEqual(["scale", "view-size"]);
	});

	it("checks layers: a name each, one content, opacity from 0 to 1", () => {
		const { block, problems } = readSceneBlock(`picture: a.png
layers:
  - image: b.png
  - name: Twice
  - name: Twice
  - name: Both
    image: b.png
    drawing: c.svg
  - name: Faded
    image: b.png
    at: 100, 50
    size: 200 x 100
    scale: 10 px = 1 m
    opacity: 2
    locked: yes
`);
		const scene = block as Scene;
		expect(scene.layers.map((l) => l.name)).toEqual(["Twice", "Faded"]);
		expect(scene.layers[0].content).toEqual({ kind: "group" });
		expect(scene.layers[1]).toMatchObject({ at: { x: 100, y: 50 }, size: { width: 200, height: 100 }, opacity: 1, locked: true });
		expect(problems.map((p) => p.where)).toEqual([
			"layers, item 1",
			"layers, item 3",
			"layers, item 4",
			"layers, item 5, opacity",
		]);
	});

	it("checks landmarks and views against the layers there are", () => {
		const { block, problems } = readSceneBlock(`picture: a.png
layers:
  - name: Real
landmarks:
  - at: 1, 1
    layer: Imaginary
views:
  Player: [Real, Imaginary]
`);
		const scene = block as Scene;
		expect(scene.landmarks[0].layer).toBe("");
		expect(scene.views.Player).toEqual(["Real"]);
		expect(problems.map((p) => p.where)).toEqual(["landmarks, item 1, layer", "views, Player"]);
	});

	it("warns about a landmark outside a picture of known size", () => {
		const { problems } = readSceneBlock("picture: a.png\nsize: 100 x 100\nlandmarks:\n  - at: 50, 50\n  - at: 150, 50\n  - area: 0,0 100,0 100,120");
		expect(problems.map((p) => p.where)).toEqual(["landmarks, item 2", "landmarks, item 3"]);
	});

	it("keeps study answers: label and aliases, numbers as text", () => {
		const scene = readSceneBlock(`picture: heart.png
landmarks:
  - area: 0,0 10,0 10,10
    label: Mitral valve
    aliases: [Bicuspid valve, Left AV valve]
  - at: 5, 5
    label: 7
`).block as Scene;
		expect(scene.landmarks[0].aliases).toEqual(["Bicuspid valve", "Left AV valve"]);
		expect(scene.landmarks[1].label).toBe("7");
	});

	it("keeps landmark ids unique", () => {
		const { block, problems } = readSceneBlock("picture: a.png\nlandmarks:\n  - at: 1, 1\n    id: bell\n  - at: 2, 2\n    id: bell");
		expect((block as Scene).landmarks.map((l) => l.id)).toEqual(["bell", ""]);
		expect(problems[0].where).toBe("landmarks, item 2, id");
	});

	it("reads a calibrated scene", () => {
		const scene = readSceneBlock("picture: plan.png\nscale: 50 px = 1 m\ncalibrated: 100,100 600,100 = 10 m\nunits: m").block as Scene;
		expect(scene.scale).toEqual({ pixels: 50, amount: 1, unit: "m" });
		expect(scene.calibrated?.amount).toBe(10);
		expect(scene.units).toBe("m");
	});
});

describe("a window block", () => {
	it("reads DESIGN.md's window example", () => {
		const { block, problems } = readSceneBlock('show: "[[Saltmarsh]]"\nfocus: The Drowned Bell\nzoom: 2\nview: Player');
		expect(problems).toEqual([]);
		expect(block).toEqual<SceneWindow>({
			kind: "window",
			format: 1,
			show: "[[Saltmarsh]]",
			focus: "The Drowned Bell",
			zoom: 2,
			view: "Player",
			study: null,
			tour: "",
			compare: null,
			viewSize: null,
			align: "center",
		});
	});

	it("opens in study mode", () => {
		const window = readSceneBlock('show: "[[Heart]]"\nstudy: where\nview: Chambers').block as SceneWindow;
		expect(window.study).toBe("where");
		expect(readSceneBlock('show: "[[Heart]]"\nstudy: quiz').problems[0].where).toBe("study");
	});

	it("is a window or a scene, not both", () => {
		const { block, problems } = readSceneBlock('picture: a.png\nshow: "[[Other]]"');
		expect(block).toBeNull();
		expect(problems[0].message).toMatch(/not both/);
	});

	it("warns about scene settings it can't use", () => {
		const { problems } = readSceneBlock('show: "[[Other]]"\nlandmarks: []');
		expect(problems.map((p) => p.where)).toEqual(["landmarks"]);
	});
});
