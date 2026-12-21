import { describe, expect, it } from "vitest";
import { defaultTerrains } from "../src/measure/terrain";
import {
	History,
	COALESCE_MS,
	copyScene,
	deleteLayer,
	landmarkGroups,
	landmarkName,
	moveLayer,
	renameLayer,
	sameScene,
	validSelection,
} from "../src/editor/draft";
import { findTargetFence, unchangedSince } from "../src/editor/save";
import { readSceneBlock } from "../src/scene/read";
import { Scene } from "../src/scene/types";
import { migrateData } from "../src/settings";
import { blankLook } from "../src/look";
import { defaultTravelModes } from "../src/measure/travel";

const SOURCE = `picture: map.png
layers:
  - name: GM
    image: gm.png
  - name: Routes
landmarks:
  - at: 10, 20
    label: Port
  - at: 30, 40
    layer: GM
  - area: 0,0 10,0 10,10
    layer: Routes
views:
  Player: [Routes]
  GM: [GM, Routes]`;

const scene = (): Scene => {
	const { block } = readSceneBlock(SOURCE);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
};

describe("the draft", () => {
	it("is a copy that shares nothing", () => {
		const a = scene();
		const b = copyScene(a);
		b.landmarks[0].label = "Changed";
		expect(a.landmarks[0].label).toBe("Port");
		expect(sameScene(a, b)).toBe(false);
		b.landmarks[0].label = "Port";
		expect(sameScene(a, b)).toBe(true);
	});

	it("renames a layer everywhere it's named, and refuses a name in use", () => {
		const s = scene();
		expect(renameLayer(s, 0, "Secrets")).toBe(true);
		expect(s.landmarks[1].layer).toBe("Secrets");
		expect(s.views.GM).toEqual(["Secrets", "Routes"]);
		expect(renameLayer(s, 0, "Routes")).toBe(false);
		expect(renameLayer(s, 0, "  ")).toBe(false);
		expect(s.layers[0].name).toBe("Secrets");
	});

	it("deletes a layer but keeps its landmarks, on the picture", () => {
		const s = scene();
		deleteLayer(s, 0);
		expect(s.layers.map((l) => l.name)).toEqual(["Routes"]);
		expect(s.landmarks).toHaveLength(3);
		expect(s.landmarks[1].layer).toBe("");
		expect(s.views).toEqual({ Player: ["Routes"], GM: ["Routes"] });
	});

	it("moves layers within the stack", () => {
		const s = scene();
		expect(moveLayer(s, 0, -1)).toBe(false);
		expect(moveLayer(s, 0, 1)).toBe(true);
		expect(s.layers.map((l) => l.name)).toEqual(["Routes", "GM"]);
		expect(moveLayer(s, 1, 1)).toBe(false);
	});

	it("groups landmarks as the tree lists them", () => {
		expect(landmarkGroups(scene())).toEqual([
			{ layer: "", indexes: [0], notes: [] },
			{ layer: "GM", indexes: [1], notes: [] },
			{ layer: "Routes", indexes: [2], notes: [] },
		]);
	});

	it("names landmarks without labels by what they are", () => {
		const s = scene();
		expect(landmarkName(s.landmarks[0])).toBe("Port");
		expect(landmarkName(s.landmarks[1])).toBe("Point at 30, 40");
		expect(landmarkName(s.landmarks[2])).toBe("Area of 3 points");
	});

	it("falls back to the scene when the selection has gone", () => {
		const s = scene();
		expect(validSelection(s, { kind: "landmark", index: 2 })).toEqual({ kind: "landmark", index: 2 });
		expect(validSelection(s, { kind: "landmark", index: 9 })).toEqual({ kind: "scene" });
		expect(validSelection(s, { kind: "layer", index: 5 })).toEqual({ kind: "scene" });
	});
});

describe("History", () => {
	it("merges quick edits into one step and keeps separate ones apart", () => {
		let now = 1000;
		const history = new History(() => now);
		const s = scene();
		history.reset(s);
		s.landmarks[0].label = "P";
		history.record(s);
		now += 100;
		s.landmarks[0].label = "Po";
		history.record(s);
		now += COALESCE_MS + 1;
		s.landmarks[0].label = "Pot";
		history.record(s);
		s.landmarks.pop();
		history.record(s, true);

		const back1 = history.undo(s) as Scene;
		expect(back1.landmarks).toHaveLength(3);
		expect(back1.landmarks[0].label).toBe("Pot");
		const back2 = history.undo(back1) as Scene;
		expect(back2.landmarks[0].label).toBe("Po");
		const back3 = history.undo(back2) as Scene;
		expect(back3.landmarks[0].label).toBe("Port");
		expect(history.undo(back3)).toBeNull();
		expect(history.redo(back3)?.landmarks[0].label).toBe("Po");
	});

	it("drops redo after a new edit", () => {
		const history = new History(() => 0);
		const s = scene();
		history.reset(s);
		s.align = "left";
		history.record(s, true);
		const back = history.undo(s) as Scene;
		expect(history.canRedo).toBe(true);
		back.align = "right";
		history.record(back, true);
		expect(history.canRedo).toBe(false);
	});
});

describe("finding the block again to save", () => {
	const note = (a: string, b: string): string => `Intro\n\n\`\`\`anvil-landmarks\n${a}\n\`\`\`\n\n\`\`\`anvil-landmarks\n${b}\n\`\`\`\n`;

	it("finds it at its index while it holds what was read", () => {
		const fence = findTargetFence(note("picture: a.png", "picture: b.png"), 1, "picture: b.png");
		expect(fence?.index).toBe(1);
		expect(fence && unchangedSince(fence, "picture: b.png\n")).toBe(true);
	});

	it("follows it when a block was added above", () => {
		const text = `\`\`\`anvil-landmarks\npicture: new.png\n\`\`\`\n${note("picture: a.png", "picture: b.png")}`;
		expect(findTargetFence(text, 1, "picture: b.png")?.index).toBe(2);
	});

	it("reports a block changed since it was read", () => {
		const fence = findTargetFence(note("picture: a.png", "picture: c.png"), 1, "picture: b.png");
		expect(fence?.index).toBe(1);
		expect(fence && unchangedSince(fence, "picture: b.png")).toBe(false);
	});

	it("finds nothing when the block has gone", () => {
		expect(findTargetFence("No scenes", 0, "picture: a.png")).toBeNull();
	});
});

describe("settings", () => {
	it("reads saved settings, with defaults for anything missing or wrong", () => {
		expect(migrateData(null)).toEqual({
			dataVersion: 1,
			editorMode: "modal",
			toolbar: "over",
			wheel: "modifier",
			middleButton: "pan",
			rightButton: "none",
			useToolsFolder: true,
			folder: "Anvil",
			units: [],
			decimals: "auto",
			timeUnits: [],
			travel: defaultTravelModes(),
			terrains: defaultTerrains(),
			gridPresets: [],
			look: blankLook(),
			builtInUnits: {},
			recentColors: [],
			oldPropertiesTold: false,
			notePrefix: "anv-",
			noteProperties: {},
			formerNoteProperties: {},
		});
		expect(migrateData({ travel: [] }).travel).toEqual([]);
		expect(migrateData({ recentColors: ["#a83232", 4, "", "teal"] }).recentColors).toEqual(["#a83232", "teal"]);
		expect(migrateData({ gridPresets: [{ name: "Wilds", grid: "HEX 6 mi offset 3,4", opacity: 2, major: 5 }, { name: "Bad", grid: "circle 5" }] }).gridPresets).toEqual([
			{ name: "Wilds", grid: "hex 6 mi flat", color: "", weight: 1, opacity: 0.4, major: 5, labels: false, rule: "straight" },
		]);
		expect(migrateData({ travel: [{ name: "Cart", speed: "2 mph", hoursPerDay: 30 }, { speed: "1 mph" }] }).travel).toEqual([
			{ name: "Cart", icon: "", speed: "2 mph", hoursPerDay: null },
		]);
		expect(migrateData({ useToolsFolder: false, folder: "/Assets//Anvil/" })).toMatchObject({ useToolsFolder: false, folder: "Assets/Anvil" });
		expect(migrateData({ useToolsFolder: "yes" }).useToolsFolder).toBe(true);
		expect(migrateData({ toolbar: "below" }).toolbar).toBe("below");
		expect(migrateData({ toolbar: "sideways" }).toolbar).toBe("over");
		expect(migrateData({ wheel: "always", middleButton: "fit", rightButton: "pan" })).toMatchObject({ wheel: "always", middleButton: "fit", rightButton: "pan" });
		expect(migrateData({ wheel: "never", middleButton: 1, rightButton: "menu" })).toMatchObject({ wheel: "modifier", middleButton: "pan", rightButton: "none" });
		expect(migrateData({ editorMode: "window" }).editorMode).toBe("window");
		expect(migrateData({ editorMode: "popup" }).editorMode).toBe("modal");
		expect(migrateData({ decimals: 2 }).decimals).toBe(2);
		expect(migrateData({ decimals: 7 }).decimals).toBe("auto");
		expect(
			migrateData({
				units: [
					{ name: " league ", equals: { amount: 3, unit: "mi" } },
					{ name: "span", symbol: "sp", equals: { amount: -1, unit: "m" } },
					{ name: "" },
					"hex",
				],
			}).units
		).toEqual([
			{ name: "league", plural: "", symbol: "", equals: { amount: 3, unit: "mi" } },
			{ name: "span", plural: "", symbol: "sp", equals: null },
		]);
	});
});
