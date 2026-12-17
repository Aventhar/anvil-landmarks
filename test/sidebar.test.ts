import { describe, expect, it } from "vitest";
import { changeScene, copyLayers, revertToDefault, showView, undoChange } from "../src/sidebar/changes";
import { readSceneBlock } from "../src/scene/read";
import { findSceneFences } from "../src/scene/fences";
import { Scene } from "../src/scene/types";

const note = [
	"# Cottage",
	"",
	"```anvil-landmarks",
	"picture: plan.png",
	"layers:",
	"  - name: Grid",
	"    grid: square 70",
	"  - name: Wiring",
	"    image: wiring.png",
	"    hidden: true",
	"views:",
	"  Plan: [Grid]",
	"  Electrics: [Grid, Wiring]",
	"```",
	"",
	"After.",
].join("\n");

const sceneIn = (text: string, index = 0): Scene => {
	const { block } = readSceneBlock(findSceneFences(text)[index].source);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
};

describe("sidebar changes", () => {
	it("change the block and leave the rest of the note", () => {
		const result = changeScene(note, 0, (scene) => showView(scene, "Electrics"));
		if ("problem" in result) throw new Error(result.problem);
		expect(result.text.startsWith("# Cottage\n\n```anvil-landmarks\n")).toBe(true);
		expect(result.text.endsWith("```\n\nAfter.")).toBe(true);
		expect(sceneIn(result.text).layers.map((l) => l.hidden)).toEqual([false, false]);
	});

	it("undo, unless the block has changed since", () => {
		const result = changeScene(note, 0, (scene) => showView(scene, "Electrics"));
		if ("problem" in result) throw new Error(result.problem);
		const change = { label: "Show Electrics", path: "n.md", index: 0, before: result.before, after: result.after };
		const undone = undoChange(result.text, change);
		if ("problem" in undone) throw new Error(undone.problem);
		expect(undone.text).toBe(note);
		const edited = result.text.replace("picture: plan.png", "picture: other.png");
		expect(undoChange(edited, change)).toHaveProperty("problem");
	});

	it("leave a block with unreadable parts alone", () => {
		const broken = note.replace("picture: plan.png", "picture: plan.png\nheight: -4");
		expect(changeScene(broken, 0, () => undefined)).toHaveProperty("problem");
		expect(changeScene(note, 3, () => undefined)).toHaveProperty("problem");
	});

	it("set and go back to the default view, keeping layers added since", () => {
		const scene = sceneIn(note);
		scene.defaultLayers = copyLayers(scene.layers);
		showView(scene, "Electrics");
		scene.layers.push({ ...scene.layers[0], name: "Hexes" });
		revertToDefault(scene);
		expect(scene.layers.map((l) => [l.name, l.hidden])).toEqual([
			["Grid", false],
			["Wiring", true],
			["Hexes", true],
		]);
		const written = changeScene(note, 0, (s) => (s.defaultLayers = copyLayers(s.layers)));
		if ("problem" in written) throw new Error(written.problem);
		expect(written.text).toContain("default:");
		expect(sceneIn(written.text).defaultLayers?.map((l) => l.name)).toEqual(["Grid", "Wiring"]);
	});
});
