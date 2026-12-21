import { describe, expect, it } from "vitest";
import { readSceneBlock } from "../src/scene/read";
import { writeScene } from "../src/scene/write";
import { Scene } from "../src/scene/types";
import { changeScene, showView } from "../src/sidebar/changes";
import {
	applyView,
	changeViewed,
	clearViewSettings,
	differsInView,
	editView,
	sameAsEveryView,
	settingsForEveryView,
	settled,
	useForEveryView,
	viewed,
} from "../src/scene/view-settings";
import { renameView, saveView } from "../src/scene/views";
import { sameScene } from "../src/editor/draft";

const SOURCE = [
	"picture: map.png",
	"layers:",
	"  - name: Grid",
	"    grid: hex 70 flat",
	"    opacity: 0.4",
	"  - name: Fog",
	"    fog: true",
	"overlays:",
	"  - name: Compass",
	"    image: compass.svg",
	"    at: top right",
	"views:",
	"  Players: [Grid, Fog]",
	"  GM:",
	"    layers: [Grid, Fog]",
	"    layer-settings:",
	"      Fog:",
	"        opacity: 30%",
	"        soft: 24",
	"      Grid:",
	"        grid: hex 70 flat dots",
	"        color: red",
	"        major: none",
	"    overlay-settings:",
	"      Compass:",
	"        at: top left 20, 30",
	"        turned: 15",
	"shown-view: GM",
].join("\n");

function scene(source = SOURCE): Scene {
	const { block, problems } = readSceneBlock(source);
	expect(problems).toEqual([]);
	if (block?.kind !== "scene") throw new Error("not a scene");
	return block;
}

const layer = (s: Scene, name: string) => s.layers.find((l) => l.name === name)!;

describe("a view's own settings", () => {
	it("are read from the block, kept apart from the scene's", () => {
		const s = scene();
		expect(layer(s, "Fog").opacity).toBe(1);
		expect(s.viewSettings?.GM.layers.Fog).toEqual({ opacity: 0.3, soft: 24 });
		expect(s.viewSettings?.GM.layers.Grid.grid?.dots).toBe(true);
		// "major: none" is the grid's own already, so it isn't the view's.
		expect(s.viewSettings?.GM.layers.Grid.style).toEqual({ color: "red" });
		expect(s.viewSettings?.GM.overlays.Compass).toEqual({ corner: "top left", offset: { x: 20, y: 30 }, turned: 15 });
		expect(s.shownView).toBe("GM");
	});

	it("are written the way they're read", () => {
		const s = scene();
		expect(scene(writeScene(s))).toEqual(s);
	});

	it("show over the scene's while their view is shown", () => {
		const s = scene();
		const gm = viewed(s);
		expect(layer(gm, "Fog").opacity).toBe(0.3);
		expect(layer(gm, "Fog").content).toMatchObject({ kind: "fog", soft: 24 });
		expect(gm.overlays[0]).toMatchObject({ corner: "top left", turned: 15 });
		// The scene itself is left alone.
		expect(layer(s, "Fog").opacity).toBe(1);
		// Players shows the same layers: which view applies is the one last shown.
		showView(s, "Players");
		expect(layer(viewed(s), "Fog").opacity).toBe(1);
	});

	it("take a change made while their view is shown, leaving the scene's as it was", () => {
		const s = changeViewed(scene(), (v) => {
			layer(v, "Fog").opacity = 0.5;
			layer(v, "Grid").opacity = 0.8;
			v.overlays[0].width = 120;
		});
		expect(layer(s, "Fog").opacity).toBe(1);
		expect(layer(s, "Grid").opacity).toBe(0.4);
		expect(s.overlays[0].width).toBeNull();
		expect(s.viewSettings?.GM.layers.Fog).toEqual({ opacity: 0.5, soft: 24 });
		expect(s.viewSettings?.GM.layers.Grid.opacity).toBe(0.8);
		expect(s.viewSettings?.GM.overlays.Compass.width).toBe(120);
	});

	it("drop a setting changed back to the scene's", () => {
		const s = changeViewed(scene(), (v) => {
			const fog = layer(v, "Fog");
			fog.opacity = 1;
			if (fog.content.kind === "fog") fog.content.soft = 0;
		});
		expect(s.viewSettings?.GM.layers.Fog).toBeUndefined();
	});

	it("leave showing, hiding and locking to every view", () => {
		const s = changeViewed(scene(), (v) => {
			layer(v, "Fog").locked = true;
		});
		expect(layer(s, "Fog").locked).toBe(true);
		expect(s.viewSettings?.GM.layers.Fog).toEqual({ opacity: 0.3, soft: 24 });
	});

	it("change the scene's own with every view chosen", () => {
		const s = changeViewed(scene(), (v) => (layer(v, "Fog").opacity = 0.9), true);
		expect(layer(s, "Fog").opacity).toBe(0.9);
		expect(s.viewSettings?.GM.layers.Fog.opacity).toBe(0.3);
	});

	it("are a view's own when no view has any yet", () => {
		const s = scene(["picture: map.png", "layers:", "  - name: Fog", "    fog: true", "views:", "  GM: [Fog]", "  Players: [Fog]"].join("\n"));
		showView(s, "GM");
		const changed = changeViewed(s, (v) => (layer(v, "Fog").opacity = 0.3));
		expect(changed.viewSettings?.GM.layers.Fog).toEqual({ opacity: 0.3 });
		const written = writeScene(changed);
		expect(written).toContain("layer-settings:");
		expect(written).toContain("shown-view: GM");
	});

	it("go through the sidebar's changes", () => {
		const result = changeScene("```anvil-landmarks\n" + SOURCE + "\n```\n", 0, (v) => (layer(v, "Fog").opacity = 0.6));
		if ("problem" in result) throw new Error(result.problem);
		const s = scene(result.after);
		expect(layer(s, "Fog").opacity).toBe(1);
		expect(s.viewSettings?.GM.layers.Fog.opacity).toBe(0.6);
	});

	it("can be dropped, or made every view's", () => {
		const s = scene();
		clearViewSettings(s, "GM", "overlay", "Compass");
		expect(s.viewSettings?.GM.overlays.Compass).toBeUndefined();
		settingsForEveryView(s, "GM", "layer", "Fog");
		expect(layer(s, "Fog").opacity).toBe(0.3);
		expect(s.viewSettings?.GM.layers.Fog).toBeUndefined();
	});

	it("follow a view renamed, and go with it deleted", () => {
		const s = scene();
		renameView(s, "GM", "Game master");
		expect(s.viewSettings?.["Game master"].layers.Fog.opacity).toBe(0.3);
		expect(s.shownView).toBe("Game master");
		expect(scene(writeScene(s))).toEqual(s);
	});

	it("start a view saved from another shown", () => {
		const s = scene();
		saveView(s, "Handout");
		expect(s.viewSettings?.Handout.layers.Fog.opacity).toBe(0.3);
		expect(s.shownView).toBe("Handout");
	});

	it("warn about what a layer can't have, and names the scene doesn't have", () => {
		const { problems } = readSceneBlock(
			["picture: map.png", "layers:", "  - name: Fog", "    fog: true", "views:", "  GM:", "    layers: [Fog]", "    layer-settings:", "      Fog: { grid: square 70 }", "      Roads: { opacity: 0.5 }"].join("\n")
		);
		expect(problems.map((p) => p.where)).toEqual(["views, GM, layer-settings, Fog", "views, GM, layer-settings, Roads"]);
	});
});

describe("editing a view's settings in the editor", () => {
	it("shows the view, and saves what was changed as its own", () => {
		const draft = editView(scene(), "GM");
		expect(layer(draft, "Fog").opacity).toBe(0.3);
		layer(draft, "Fog").opacity = 0.2;
		const out = settled(draft);
		expect(out.editing).toBeUndefined();
		expect(layer(out, "Fog").opacity).toBe(1);
		expect(out.viewSettings?.GM.layers.Fog.opacity).toBe(0.2);
	});

	it("isn't a change until something is", () => {
		const s = scene();
		expect(sameScene(editView(s, "GM"), s)).toBe(true);
	});

	it("goes back to every view's settings, or makes the view's every view's", () => {
		const draft = editView(scene(), "GM");
		expect(differsInView(draft, "layer", "Fog")).toBe(true);
		sameAsEveryView(draft, "layer", "Fog");
		expect(layer(draft, "Fog").opacity).toBe(1);
		expect(differsInView(draft, "layer", "Fog")).toBe(false);
		useForEveryView(draft, "overlay", "Compass");
		const out = settled(draft);
		expect(out.overlays[0]).toMatchObject({ corner: "top left", turned: 15 });
		expect(out.viewSettings?.GM.overlays.Compass).toBeUndefined();
		expect(out.viewSettings?.GM.layers.Fog).toBeUndefined();
	});

	it("switches views, keeping each one's changes", () => {
		let draft = editView(scene(), "GM");
		layer(draft, "Grid").opacity = 0.9;
		draft = editView(draft, "Players");
		expect(layer(draft, "Grid").opacity).toBe(0.4);
		layer(draft, "Grid").opacity = 0.1;
		draft = editView(draft, "");
		expect(draft.editing).toBeUndefined();
		expect(draft.viewSettings?.GM.layers.Grid.opacity).toBe(0.9);
		expect(draft.viewSettings?.Players.layers.Grid.opacity).toBe(0.1);
		expect(layer(draft, "Grid").opacity).toBe(0.4);
	});

	it("applies a view without changing the scene", () => {
		const s = scene();
		const before = writeScene(s);
		applyView(s, "GM");
		expect(writeScene(s)).toBe(before);
	});
});
