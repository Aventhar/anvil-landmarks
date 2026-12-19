import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { Scene, SceneWindow } from "../src/scene/types";
import {
	clampDivider,
	compareChoices,
	compareText,
	defaultSides,
	dividerOnPicture,
	findSide,
	readCompareText,
	sideLayers,
	sideName,
} from "../src/compare/compare";

const SOURCE = [
	"picture: town.png",
	"layers:",
	"  - name: Old map",
	"    image: old.png",
	"  - name: New map",
	"    image: new.png",
	"    hidden: true",
	"  - name: Roads",
	"    image: roads.png",
	"  - name: Border",
	"    frame: border.png",
	"views:",
	"  Then: [Old map]",
	"  Now: [New map, Roads]",
	"compare: Old map | New map",
].join("\n");

function read(source = SOURCE): { scene: Scene; where: string[] } {
	const { block, problems } = readSceneBlock(source);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return { scene: block, where: problems.map((p) => p.where) };
}

const shown = (scene: Scene, layers = scene.layers): string[] => layers.filter((l) => !l.hidden).map((l) => l.name);

describe("comparing in a block", () => {
	it("reads two names with a bar between, and goes round the block", () => {
		const { scene: s, where } = read();
		expect(where).toEqual([]);
		expect(s.compare).toEqual({ left: "Old map", right: "New map" });
		const text = writeScene(s);
		expect(text).toContain("compare: Old map | New map\n");
		expect(readSceneBlock(text).block).toEqual(s);
	});

	it("warns about anything but two names", () => {
		const { scene: s, where } = read("picture: a.png\ncompare: Old map");
		expect(s.compare).toBeNull();
		expect(where).toEqual(["compare"]);
		expect(readCompareText(" A |B ")).toEqual({ left: "A", right: "B" });
		expect(readCompareText("A | B | C")).toBeNull();
		expect(compareText({ left: "A", right: "B" })).toBe("A | B");
	});

	it("lets a window open compared", () => {
		const { block } = readSceneBlock('show: "[[Town]]"\ncompare: Then | Now');
		expect((block as SceneWindow).compare).toEqual({ left: "Then", right: "Now" });
	});
});

describe("the two sides", () => {
	it("are views, then layers from the top, then the picture alone", () => {
		const { scene: s } = read();
		expect(compareChoices(s).map(sideName)).toEqual(["Then", "Now", "Border", "Roads", "New map", "Old map", "The picture alone"]);
		expect(defaultSides(s).map(sideName)).toEqual(["Then", "Now"]);
		const bare = read("picture: a.png\nlayers:\n  - name: Plan\n    image: plan.png").scene;
		expect(defaultSides(bare).map(sideName)).toEqual(["Plan", "The picture alone"]);
	});

	it("are found by name: a view, then a layer, then the picture", () => {
		const { scene: s } = read();
		expect(findSide(s, "now")).toEqual({ kind: "view", name: "Now" });
		expect(findSide(s, "ROADS")).toEqual({ kind: "layer", name: "Roads" });
		expect(findSide(s, "picture")).toEqual({ kind: "picture" });
		expect(findSide(s, "Border")).toEqual({ kind: "layer", name: "Border" });
		expect(findSide(s, "Pond")).toBeNull();
	});

	it("show a view's layers, a frame read from an earlier version in every view", () => {
		const { scene: s } = read();
		expect(shown(s, sideLayers(s, { kind: "view", name: "Now" }, { kind: "picture" }))).toEqual(["New map", "Roads", "Border"]);
	});

	it("show two layers on the same ground: each on, the other off, the rest as shown", () => {
		const { scene: s } = read();
		const [old, next] = [{ kind: "layer", name: "Old map" } as const, { kind: "layer", name: "New map" } as const];
		expect(shown(s, sideLayers(s, old, next))).toEqual(["Old map", "Roads", "Border"]);
		expect(shown(s, sideLayers(s, next, old))).toEqual(["New map", "Roads", "Border"]);
		expect(shown(s, sideLayers(s, { kind: "picture" }, old))).toEqual([]);
		// The scene itself is left as it was.
		expect(shown(s)).toEqual(["Old map", "Roads", "Border"]);
	});
});

describe("the divider", () => {
	it("stays off the edges, and falls on the picture where the camera puts it", () => {
		expect(clampDivider(-1)).toBe(0.02);
		expect(clampDivider(0.4)).toBe(0.4);
		expect(dividerOnPicture(0.5, 800, { x: 100, zoom: 2 })).toBe(150);
	});
});
